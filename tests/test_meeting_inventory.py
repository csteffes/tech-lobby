import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from scripts.committee_meetings import collect_meetings, normalize
from scripts.congress_sources import Sources


def event(number, chamber="House"):
    return dict(congress=119, eventId=str(number), title="AI research", chamber=chamber)


class MeetingInventory(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.src = Sources(cache=Path(temp.name))
        for mock in (patch.dict(os.environ, DATA_GOV_API_KEY="test", CONGRESS_MEETING_BUDGET="2"),
                     patch("scripts.committee_meetings.time.sleep")):
            mock.start()
            self.addCleanup(mock.stop)

    def collect(self, rows, count=None):
        def reply(key, *args, **kwargs):
            if key.startswith("meeting-list/"):
                return dict(pagination={"count": count or len(rows)}, committeeMeetings=rows)
            return dict(committeeMeeting=next(r for r in rows if
                        key == f"meetings/119/{r['chamber'].lower()}/{r['eventId']}"))
        with patch.object(self.src, "json", side_effect=reply), patch.object(self.src, "checked", return_value="2026-12-27"):
            return collect_meetings(self.src, [119], set())

    def test_no_pilot_padding_and_no_chamber_inference(self):
        result = self.collect([event(9, "NoChamber"), event(9)])
        self.assertEqual(result["indexed"], 2)
        self.assertEqual(result["coverage"], "inventory")
        self.assertEqual({m["chamber"] for m in result["meetings"]}, {"NoChamber", "House"})

    def test_duplicate_panels_and_repaired_link_stay_local_to_event(self):
        row = event(118560)
        url = "https://www.congress.gov/119/meeting/house/118560/witnesses/HHRG-119-IF14-Wstate-IbrahimA-20250903.pdf"
        row["witnessDocuments"] = [dict(documentType=kind, url=url) for kind in
                                   ("Witness Biography", "Witness Statement", "Witness Support Document")]
        row["witnesses"] = [dict(name=name, organization="American Psychological Association")
                            for name in ("Dr. Vaile Wright", "Dr. C. Vaile Wright")]
        result = normalize(row)
        self.assertEqual(len(result["documents"]), 1)
        self.assertEqual(result["documents"][0]["kind"], "statement")
        self.assertIn("energycommerce.house.gov", result["documents"][0]["url"])
        self.assertEqual(len(result["witnesses"]), 1)
        other = normalize({**row, "eventId": "119189"})
        self.assertEqual(other["documents"][0]["url"], url)
        self.assertEqual(len(other["witnesses"]), 2)

    def test_unassigned_chamber_uses_verified_public_link(self):
        row = event(338969, "NoChamber")
        url = "https://www.congress.gov/event/119th-Congress/joint-event/338969"
        row["videos"] = [{"url": url + "2"}, {"url": url}]
        self.assertEqual(normalize(row)["url"], url)
        self.assertEqual(normalize(row)["chamber"], "NoChamber")

    def test_original_program_fills_only_missing_roles_in_the_verified_event(self):
        row = event(119165)
        row["witnesses"] = [dict(name="Mr. Dmitri Alperotvitch"), dict(name="Mr. Kyle Chan", position="Updated")]
        first, second = normalize(row)["witnesses"]
        self.assertEqual(first["name"], "Mr. Dmitri Alperovitch")
        self.assertEqual(first["organization"], "Silverado Policy Accelerator")
        self.assertEqual(second["position"], "Updated")
        other = normalize({**row, "eventId": "119166"})["witnesses"][0]
        self.assertEqual(other["name"], "Mr. Dmitri Alperotvitch")
        self.assertIsNone(other["organization"])

    def test_next_run_resumes_using_only_verified_saved_bytes(self):
        rows = [event(1), event(2), event(3)]
        with patch("scripts.congress_sources.urllib.request.urlopen") as fetch:
            response = fetch.return_value.__enter__.return_value
            response.headers.get_content_type.return_value = "application/json"
            response.headers.get.return_value = None
            def refresh():
                src = Sources(cache=self.src.cache)
                def request(req, **kwargs):
                    response.geturl.return_value = req.full_url
                    key = req.full_url.split("?")[0].split("/")[-1]
                    data = (dict(pagination={"count": 3}, committeeMeetings=rows) if key == "119" else
                            dict(committeeMeeting=rows[int(key)-1]))
                    response.read.return_value = json.dumps(data).encode()
                    return fetch.return_value
                fetch.side_effect = request
                return collect_meetings(src, [119], set())
            self.assertEqual(refresh()["pending"], 1)
            fetch.reset_mock()
            self.assertEqual(refresh()["coverage"], "inventory")
            self.assertEqual(fetch.call_count, 2)  # list plus remaining detail
            ref = self.src.cache / "refs/meetings/119/house/1.json"
            (self.src.cache / "raw" / json.loads(ref.read_bytes())["sha256"]).write_bytes(b"truncated")
            fetch.reset_mock()
            self.assertEqual(refresh()["pending"], 0)
            self.assertEqual(fetch.call_count, 2)

    def test_duplicate_page_and_short_page_rejected(self):
        for rows, count in (([event(1), event(1)], 2), ([event(1)], 2), ([], 5), ([event(1), event(2)], 1)):
            with self.assertRaises(ValueError):
                self.collect(rows, count)

    def test_partial_details_are_explicit(self):
        result = self.collect([event(1), event(2), event(3)])
        self.assertEqual((result["coverage"], result["indexed"], result["pending"]), ("backfill", 3, 1))
        self.assertEqual(len(result["meetings"]), 2)

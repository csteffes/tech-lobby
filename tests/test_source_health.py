import os
import tempfile
import unittest
from pathlib import Path
from copy import deepcopy
from datetime import datetime, timezone, timedelta
from unittest.mock import Mock, patch

from scripts.printed_hearings import MODS, PACKAGE, SPECIAL_PATH, collect_volumes, fetch_volume, inventory, link_publication, normalize
from scripts.source_health import DAILY, WEEKLY, MONTHLY, freshness, hearing_coverage, reminders


class SourceHealth(unittest.TestCase):
    now = datetime(2026, 12, 28, 3, tzinfo=timezone.utc)

    def setUp(self):
        jobs = {k: dict(status="checked", success="2026-12-27") for k in DAILY | WEEKLY | MONTHLY}
        rows = [dict(group=k, name=k, checked="2026-12-28") for k in jobs]
        self.release = dict(through="2026-q3", jobs=jobs, sources=rows)
        self.assertEqual(freshness(self.release, self.now), [])

    def test_assembly_cannot_mask_failed_groups_or_old_inputs(self):
        self.release["jobs"]["election"]["status"] = "key required"
        self.release["jobs"]["ledger"]["success"] = "2026-12-10"
        next(r for r in self.release["sources"] if r["name"] == "states")["checked"] = "2026-12-05"
        self.release["sources"] = [r for r in self.release["sources"] if r["name"] != "comments"]
        errors = freshness(self.release, self.now)
        self.assertEqual(len(errors), 4)
        for group in ("states", "comments", "ledger", "election"):
            self.assertTrue(any(group in e for e in errors))

    def test_editorial_review_never_gets_a_new_date_from_routine_updates(self):
        self.release["editorial"] = {"nonprofitGifts": {"reviewed": "2026-12-26", "due": "2027-03-26"}}
        self.assertEqual(reminders(self.release, self.now.date()), [])
        self.assertEqual(len(reminders(self.release, self.now.date() + timedelta(days=90))), 1)

    def test_quarter_hold_is_bounded(self):
        now = datetime(2027, 1, 25, 18, tzinfo=timezone.utc)
        for k, j in self.release["jobs"].items():
            j["success"] = "2027-01-20" if k == "lobbying" else "2027-01-25"
        for r in self.release["sources"]:
            r["checked"] = self.release["jobs"][r["group"]]["success"]
        self.assertFalse(freshness(self.release, now))
        self.assertTrue(any("2026-q4" in err for err in freshness(self.release, now + timedelta(days=3))))

    def test_incomplete_claim_or_unchecked_id_fails(self):
        c = dict(sources={"meetings/119/house/1": {}, "volumes/119/house/11": {}})
        m = dict(coverage="inventory", pending=0, indexed=1, meetings=[{"id": "119-house-1"}])
        p = dict(indexed=1, incomplete=[], volumes=[{"id": "119-house-11"}])
        hearing_coverage(c, m, p)
        with self.assertRaises(ValueError):
            hearing_coverage(c, {**m, "indexed": 2, "pending": 1}, p)
        with self.assertRaises(ValueError):
            hearing_coverage(c, m, {**p, "incomplete": ["119-house-11"]})
        with self.assertRaises(ValueError):
            hearing_coverage(c, {**m, "meetings": [{"id": "119-senate-1"}]}, p)


class PrintedHearings(unittest.TestCase):
    row = dict(chamber="House", congress=119, jacketNumber=64590, updateDate="2026-11-07T22:26:58Z",
               url="https://api.congress.gov/v3/hearing/119/house/64590")

    @patch.dict(os.environ, DATA_GOV_API_KEY="fixture")
    @patch("scripts.printed_hearings.time.sleep")
    def test_paced_volume_replay_with_incomplete_upstream_record(self, sleep):
        rows = [dict(self.row, url=f"https://api.congress.gov/v3/hearing/119/house/{n}", jacketNumber=n)
                for n in range(1, 6)]
        def get(name, url, **kwargs):
            if name.startswith("volume-list/"):
                return dict(hearings=rows, pagination={"count": 5})
            n = int(name.split("/")[-1])
            record = dict(rows[n-1], title="AI research" if n != 2 else "Other topic")
            if n != 3:
                record["formats"] = [{"type": "PDF",
                                      "url": f"https://congress.gov/119/chrg/CHRG-119hhrg{n}/test.pdf"}]
            return dict(hearing=record)
        with tempfile.TemporaryDirectory() as folder:
            src = Mock(offline=False, cache=Path(folder))
            src.json.side_effect = get
            src.checked.return_value = "2026-12-28"
            result = collect_volumes(src, [119], {})
        self.assertEqual(sleep.call_count, 5)
        self.assertEqual(result["indexed"], 5)
        self.assertEqual(result["incomplete"], ["119-house-3"])
        self.assertEqual([v["jacket"] for v in result["volumes"]], ["5", "4", "1"])

    def test_same_day_and_explicit_id_alone_do_not_establish_an_event_link(self):
        meeting = "119-house-118333"
        events = {meeting: dict(date="2025-06-04", title="AI in the Everyday")}
        item = dict(id="119-house-60677", title="Stopping illegal robocalls and robotexts",
                    dates=["2025-06-04"], meeting=meeting)
        self.assertIsNone(link_publication(item, events)["meeting"])
        same = {**item, "title": "‘AI in the Everyday’"}
        self.assertEqual(link_publication(same, events)["meeting"], meeting)
        self.assertIsNone(link_publication(dict(same, dates=["2025-06-05"]), events)["meeting"])
        self.assertIsNone(link_publication(dict(same, meeting=None), events)["meeting"])

    def test_reviewed_cross_reference_is_bound_to_the_exact_package_committee_and_date(self):
        meeting = "119-house-118621"
        events = {meeting: dict(date="2025-09-17", committees=["hsgo12"])}
        item = dict(id="119-house-61734", title="Shaping Tomorrow", dates=["2025-09-17"],
                    text=None, pdf="https://congress.gov/119/chrg/CHRG-119hhrg61734/file.pdf",
                    meeting="119-house-118620")
        self.assertEqual(link_publication(item, events)["meeting"], meeting)
        for change in (dict(meeting="119-house-118622"), dict(pdf=item["pdf"].replace("61734", "2"))):
            with self.assertRaises(ValueError):
                link_publication({**item, **change}, events)
        with self.assertRaises(ValueError):
            link_publication(item, {meeting: dict(date="2025-09-17", committees=["hsgo00"])})

    def test_official_fallback_is_limited_to_the_confirmed_jacket_and_status(self):
        src = Mock(offline=False)
        name = "volumes/" + SPECIAL_PATH
        src.json.side_effect = ValueError(f"Congress API check failed for {name} (HTTP 404)")
        src.read.return_value = f"""<mods xmlns="http://www.loc.gov/mods/v3">
          <titleInfo><title>Artificial intelligence</title></titleInfo>
          <extension><accessId>{PACKAGE}</accessId><congress>119</congress><chamber>HOUSE</chamber>
            <docClass>HHRG</docClass><heldDate>2025-05-08</heldDate>
            <congCommittee><name>Armed Services</name></congCommittee></extension>
          <location><url>https://www.govinfo.gov/content/pkg/{PACKAGE}/pdf/{PACKAGE}.pdf</url>
            <url>https://www.govinfo.gov/content/pkg/{PACKAGE}/html/{PACKAGE}.htm</url></location>
          </mods>""".encode()
        item = fetch_volume(src, SPECIAL_PATH, name, {"X-Api-Key": "fixture"}, False, False)
        self.assertEqual(item["id"], "119-house-64590")
        src.read.assert_called_once_with(name, MODS, "xml")
        with self.assertRaises(ValueError):
            fetch_volume(src, "119/house/999", name, {}, False, False)
        src.json.side_effect = ValueError("Congress API check failed for volumes/119/house/64590 (HTTP 403)")
        with self.assertRaises(ValueError):
            fetch_volume(src, SPECIAL_PATH, name, {}, False, False)
        src.offline = True
        src.read.return_value = src.read.return_value.replace(b"2025-05-08", b"2026-05-08")
        with self.assertRaises(ValueError):
            fetch_volume(src, SPECIAL_PATH, name, {}, False, True)

    def test_deduplicate_identical_listing_only(self):
        src = Mock()
        src.json.return_value = dict(pagination={"count": 2}, hearings=[self.row, deepcopy(self.row)])
        indexed, repeats = inventory(src, [119], {})
        self.assertEqual(list(indexed), ["119/house/64590"])
        self.assertEqual(repeats, 1)
        src.json.return_value["hearings"][1]["updateDate"] = "2026-12-01T00:00:00Z"
        with self.assertRaises(ValueError):
            inventory(src, [119], {})

    def test_explicit_association_and_document_hosts(self):
        path = "119/house/64590"
        item = {**self.row, "associatedMeeting": {"eventId": "123"},
                "formats": [{"type": "PDF", "url": "https://example.org/119/chrg/CHRG-119hhrg123/test.pdf"}]}
        self.assertIsNone(normalize(item, path)["meeting"])
        self.assertIsNone(normalize(item, path)["pdf"])
        item["associatedMeeting"]["url"] = "https://api.congress.gov/v3/committee-meeting/119/house/123?format=json"
        self.assertEqual(normalize(item, path)["meeting"], "119-house-123")
        item["associatedMeeting"]["eventId"] = "321"
        self.assertIsNone(normalize(item, path)["meeting"])
        with self.assertRaises(ValueError):
            normalize(item, "119/senate/64590")

import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from scripts.committee_meetings import collect_meetings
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

    def test_duplicate_page_and_short_page_rejected(self):
        for rows, count in (([event(1), event(1)], 2), ([event(1)], 2), ([], 5), ([event(1), event(2)], 1)):
            with self.assertRaises(ValueError):
                self.collect(rows, count)

    def test_partial_details_are_explicit(self):
        result = self.collect([event(1), event(2), event(3)])
        self.assertEqual((result["coverage"], result["indexed"], result["pending"]), ("backfill", 3, 1))
        self.assertEqual(len(result["meetings"]), 2)

import unittest
from datetime import date
from unittest.mock import MagicMock, patch
from urllib.error import HTTPError

from scripts.hearing_links import inspect_host, links, missing_panels, official, probe, validate_panels


class HearingLinks(unittest.TestCase):
    def setUp(self):
        self.event = dict(id="119-senate-1", chamber="Senate", date="2025-03-04", committees=["sscm34"],
                          title="Hearing", type="Open Hearing", status="Scheduled", witnesses=[], documents=[])
        self.witness = dict(name="Test Person", url="https://www.commerce.senate.gov/example.pdf")
        self.row = dict(id=self.event["id"], date=self.event["date"], committee="sscm34",
                        source="https://www.commerce.senate.gov/hearing", witnesses=[self.witness])

    def test_check_panel_date_and_exclude_overlaps(self):
        panel = validate_panels([self.event], {"panels": [self.row]})
        self.assertEqual(list(links([self.event], [], panel)),
                         [(self.row["source"], "program"), (self.witness["url"], "statement")])
        for field in (dict(committee="another"), dict(date="2025-03-05"), dict(id="119-senate-2"),
                      dict(source="https://example.org/"), dict(witnesses=[self.witness, self.witness])):
            with self.assertRaises(ValueError):
                validate_panels([self.event], {"panels": [dict(self.row, **field)]})
        with self.assertRaises(ValueError):
            validate_panels([dict(self.event, witnesses=[self.witness])], {"panels": [self.row]})

    def test_flag_hearings_after_one_week(self):
        day = date(2025, 3, 11)
        self.assertEqual(list(missing_panels([self.event], {}, day)), [self.event["id"]])
        for change in (dict(date="2025-03-05"), dict(status="Postponed"), dict(status="Canceled"),
                       dict(type="Open Business Meeting"), dict(witnesses=[self.witness])):
            self.assertFalse(list(missing_panels([dict(self.event, **change)], {}, day)))
        self.assertFalse(list(missing_panels([self.event], {self.event["id"]: self.row}, day)))

    def test_official_https_sources_and_pdf_bytes(self):
        for url in ("http://www.senate.gov", "https://senate.gov.invalid", "https://user@senate.gov",
                    "https://notsenate.gov", "https://example.org"):
            self.assertFalse(official(url))
        opener = MagicMock()
        response = opener.open.return_value.__enter__.return_value
        response.read.return_value = b"%PDF-1.4"
        url = self.witness["url"]
        self.assertEqual(probe(opener, url, "statement"), "ok")
        response.read.return_value = b"<html>File removed</html>"
        self.assertEqual(probe(opener, url, "statement"), "check PDF")
        opener.open.side_effect = HTTPError(url, 403, "Blocked", {}, None)
        self.assertEqual(probe(opener, url, "program"), "403")

    @patch("scripts.hearing_links.time.sleep")
    @patch("scripts.hearing_links.probe")
    def test_transient_failures_do_not_accumulate_across_successful_checks(self, fetch, sleep):
        fetch.side_effect = ["502", "TimeoutError", "ok", "403", "ok", "403", "ok", "403", "ok"]
        rows = inspect_host([(self.witness["url"], "statement")] * 7)
        self.assertEqual([row[2] for row in rows], ["ok", "403", "ok", "403", "ok", "403", "ok"])
        self.assertEqual(fetch.call_count, 9)

    @patch("scripts.hearing_links.time.sleep")
    @patch("scripts.hearing_links.probe")
    def test_access_denial_and_throttling_bound_requests(self, fetch, sleep):
        fetch.side_effect = ["429", "403", "403", "403"]
        items = [(self.witness["url"], "statement")] * 4
        self.assertEqual([r[2] for r in inspect_host(items)], ["429", "deferred", "deferred", "deferred"])
        self.assertEqual([r[2] for r in inspect_host(items)], ["403", "403", "403", "deferred"])
        self.assertEqual(fetch.call_count, 4)

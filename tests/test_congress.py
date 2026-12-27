"""Regression fixtures for temporal joins, source validation and discovery."""
import json
import io
import tempfile
import unittest
import zipfile
from datetime import date, datetime, timezone
from http.client import IncompleteRead
from pathlib import Path
from unittest.mock import patch
from xml.etree import ElementTree as ET

from scripts.bill_references import review_refs
from scripts.build_measure_references import resolve
from scripts.build_migration import chronology, package, sections
from scripts.committee_meetings import needs_check, normalize
from scripts.congress_sources import Sources, current_congress, slug_for
from scripts.federal_register import month_pages, select
from scripts.ingest_congress import parse_bill, vote_date


class CongressionalSources(unittest.TestCase):
    known = {"hr1": {"title": "A law for one", "introduced": "2025-01-01"},
             "120-hr1": {"title": "A law for two", "introduced": "2027-01-03"}}

    def test_term_activation_and_permanent_public_ids(self):
        self.assertEqual(current_congress(datetime(2027, 1, 3, 16, 59, tzinfo=timezone.utc)), 119)
        self.assertEqual(current_congress(datetime(2027, 1, 3, 17, tzinfo=timezone.utc)), 120)
        self.assertEqual(slug_for(119, "hr1"), "hr1")
        self.assertEqual(slug_for(120, "hr1"), "120-hr1")
        self.assertEqual(package("120-hr1", "ih"), "BILLS-120hr1ih")
        # No special treatment of a reused bill number.
        entry = ET.fromstring("<billStatus><bill><number>1</number><congress>120</congress>"
                              "<title>AI funding</title></bill></billStatus>")
        bill = parse_bill(entry, "hr")
        self.assertEqual(bill["slug"], "120-hr1")
        self.assertFalse(bill["vehicle"])
        self.assertIn("120th-congress", bill["url"])

    def test_quarter_not_posting_date_and_ambiguous_rollover(self):
        def check(text, period):
            return review_refs(text, self.known, "2027-07-10", period)
        self.assertEqual(check("H.R. 1", "2026-q4"), {"hr1": None})
        self.assertEqual(check("H.R. 1", "2027-q2"), {"120-hr1": None})
        self.assertTrue(all(check("H.R. 1", "2027-q1").values()))
        self.assertEqual(check("H.R. 1 (120th Congress)", "2027-q1"), {"120-hr1": None})
        self.assertEqual(check("119th Congress: H.R. 1", "2027-q1"), {"hr1": None})
        self.assertEqual(check("H.R. 1, A law for two", "2027-q1"), {"120-hr1": None})

    def test_catalog_and_title_scope_are_distinct(self):
        entry = ET.fromstring("<billStatus><bill><number>50</number><congress>120</congress>"
                              "<title>College Act</title><summaries><summary><text>Machine learning</text>"
                              "</summary></summaries></bill></billStatus>")
        catalog = []
        self.assertIsNone(parse_bill(entry, "s", catalog))
        self.assertTrue(catalog[0]["summaryHit"])
        self.assertFalse(catalog[0]["hasText"])
        filings = {"one": {"posted": "2027-01-12", "periodId": "2026-q4"}}
        result = resolve([dict(filing_uuid="one", activities=[{"description": "H.R. 1"}])], filings, self.known)
        self.assertEqual(result["citations"], {"hr1": ["one"]})
        with self.assertRaises(ValueError):
            resolve([], filings, self.known)

    def test_clerk_local_time_and_version_dates(self):
        self.assertEqual(vote_date("2026-01-21T00:05:50Z"), "2026-01-20")
        self.assertEqual(chronology("2025-09-18", "2025-08-19"), "target-earlier")
        self.assertEqual(chronology("2025-09-18", None), "unknown")
        self.assertEqual(chronology("2025-09-18", "2025-09-18"), "same-day")
        xml = b'<bill><engrossed-amendment-body><section><text>keep</text><text changed="deleted">omit</text></section></engrossed-amendment-body></bill>'
        self.assertEqual(sections(xml)[0]["text"], "keep")

    def test_meeting_recheck_and_material_labels(self):
        self.assertTrue(needs_check({"date": "2026-01-01"}, None, date(2026, 1, 7), date(2026, 1, 8)))
        self.assertFalse(needs_check({"date": "2026-01-01"}, None, date(2026, 1, 8), date(2026, 1, 9)))
        row = normalize(dict(chamber="House", congress=120, eventId="2", witnesses=[{"name":"Example"}],
                             witnessDocuments=[{"documentType":"Witness Statement", "url":"https://example.com/file.pdf"}],
                             meetingDocuments=[{"documentType":"Hearing: Transcript", "url":"https://example.com/other.pdf"}]))
        self.assertEqual([i["kind"] for i in row["documents"]], ["statement", "transcript"])
        self.assertNotIn("stance", row["witnesses"][0])

    def test_register_joins_dockets_and_deadlines(self):
        row = dict(document_number="2026-23539", publication_date="2026-11-19", title="AI rules", type="Notice",
                   comments_close_on="2026-01-19", docket_ids=["foo", "Agency-123"], html_url="https://agency.gov",
                   regulation_id_numbers=["R1", "R2"])
        extension = dict(row, document_number="other", title="Extension of comment period",
                         publication_date="2026-12-01", comments_close_on="2027-04-01")
        docs, _ = select([row, extension])
        self.assertEqual(docs[1]["commentsClose"], "2027-01-19")
        self.assertEqual(docs[1]["relatedDeadlineNotice"], "other")
        self.assertTrue(docs[1]["deadlineNeedsReview"])
        self.assertEqual(docs[1]["rins"], ["R1", "R2"])
        self.assertEqual(docs[1]["docketIds"], ["foo", "Agency-123"])
        with patch.object(Sources, "json", return_value={"total_pages":2, "count":2, "results":[row]}):
            with self.assertRaisesRegex(ValueError, "pagination mismatch"):
                month_pages(Sources(), date(2026,11,1), date(2026,11,30))

    def test_offline_replay_fails_on_missing_or_tampered_bytes(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            source = Sources(offline=True, cache=root)
            with self.assertRaises(ValueError):
                source.read("check", "https://example.com")
            (root / "refs").mkdir()
            (root / "raw").mkdir()
            (root / "refs/check.json").write_text(json.dumps({"url":"https://example.com","sha256":"wrong"}))
            (root / "raw/wrong").write_bytes(b"{}")
            with self.assertRaises(ValueError):
                source.read("check", "https://example.com")

    @patch("scripts.congress_sources.time.sleep")
    @patch("scripts.congress_sources.urllib.request.urlopen")
    def test_truncated_govinfo_archive_retries_then_preserves_good_bytes(self, open_url, sleep):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("bill.xml", b"<bill/>")
        body = buf.getvalue()
        response = open_url.return_value.__enter__.return_value
        response.headers.get_content_type.return_value = "application/zip"
        response.headers.get.return_value = None
        interrupted = IncompleteRead(body[:20], len(body)-20)
        response.read.side_effect = [interrupted, body[:-9], body]
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            args = ("bill", "https://example.com/bill.zip", "zip")
            self.assertEqual(Sources(cache=root).read(*args), body)
            self.assertEqual(sleep.call_count, 2)
            ref = root / "refs/bill.json"
            before = ref.read_bytes()
            response.read.side_effect = IncompleteRead(b"x", 10)
            with self.assertRaises(IncompleteRead):
                Sources(cache=root).read(*args)
            self.assertEqual(open_url.call_count, 7)
            self.assertEqual(ref.read_bytes(), before)
            self.assertEqual(Sources(offline=True, cache=root).read(*args), body)
            self.assertEqual(len(list((root / "raw").iterdir())), 1)

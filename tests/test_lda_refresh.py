import json
import tempfile
from datetime import date
from http.client import IncompleteRead
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch

from scripts import lda_sources
from scripts.build_ld203 import latest_reports
from scripts.build_snapshot import annotate, collapse_amendments, quarter_total
from scripts.ingest_lda import amount_status, choose, reconcile
from scripts.lda_calendar import calendar
from scripts.lda_house import form_quarter, parse


def version(code, uid, posted, description, **kwargs):
    return {"filing_year": 2026, "filing_period": "first_quarter", "filing_type": code,
            "registrant_id": 12, "client_id": 35, "filing_uuid": uid, "dt_posted": posted,
            "activities": [{"description": description}], **kwargs}


class LDARefresh(TestCase):
    def test_related_terms_stay_outside_dollar_series_and_exclude_longer_initialisms(self):
        from scripts.lda_house import RELATED
        from scripts.build_snapshot import match_categories
        for text in ("R.A.I.S.E. grant", "A.I.M. program", "funding for R.A.I.S.E"):
            self.assertIsNone(RELATED.search(text))
        for text in ("Regulation of A.I.", "A. I. policy", "GenAI tools", "the NO FAKES Act"):
            self.assertTrue(RELATED.search(text))
            self.assertFalse(match_categories(text))

    def test_cold_runner_catches_up_from_last_release_before_a_held_candidate(self):
        from scripts import ingest_lda
        with tempfile.TemporaryDirectory() as folder, patch.object(ingest_lda, "CACHE", Path(folder)), \
                patch.object(ingest_lda, "DATA", Path(folder)), patch.object(ingest_lda, "posted", return_value=[]) as query:
            window = {"through": "2026-12-27", "firstPostingDate": "2026-12-20"}
            (Path(folder) / "lda-coverage.json").write_text(json.dumps({
                "status": "reconciled", "unresolved": 0, "apiWindow": window}))
            day = date(2027, 1, 14)
            with self.assertRaises(ValueError):
                ingest_lda.incremental(day, True)
            fresh = ingest_lda.incremental(day, False)
            self.assertEqual(fresh["from"], "2026-12-20")
            self.assertEqual(fresh["through"], day.isoformat())
            self.assertEqual(query.call_args_list[0].args[0], date(2026, 12, 20))
            self.assertEqual(query.call_args_list[-1].args[1], day)
            self.assertEqual(query.call_count, 4)
            (Path(folder) / "posting-watermark.json").write_text(json.dumps({**window, "through": "2027-01-13"}))
            self.assertEqual(ingest_lda.incremental(day, False), fresh)

    def test_delayed_release_across_year(self):
        with patch.dict("os.environ", {"LOBBIED_THROUGH": ""}):
            self.assertEqual(calendar(today=date(2027, 1, 5))[-1][0], "2026-q3")
            self.assertEqual(calendar(today=date(2027, 1, 28))[-1][0], "2026-q4")
            self.assertEqual(calendar(today=date(2027, 4, 28))[-1][0], "2027-q1")
            with self.assertRaises(ValueError):
                calendar("2026-q4", today=date(2027, 1, 10))

    def test_registration_cannot_replace_quarterly_activity(self):
        early = version("Q1", "old", "2026-04-18T10:30:00Z", "AI")
        late = version("1A", "amend", "2026-09-10T10:30:00Z", "Cybersecurity")
        reg = version("RA", "registration", "2026-09-14T10:30:00Z", "AI")
        self.assertEqual(collapse_amendments([late, early, reg]), [late])
        self.assertEqual(annotate(late, {})["categories"], [])
        self.assertEqual(form_quarter("3@Y"), 3)
        self.assertIsNone(form_quarter("RR"))
        self.assertIsNone(form_quarter("YY"))

    def test_conflicting_reports_are_held(self):
        f = version("Q1", "x", "2026-04-18T10:30:00Z", "AI")
        with self.assertRaises(ValueError):
            collapse_amendments([f, {**f, "filing_uuid": "y"}])
        with self.assertRaises(ValueError):
            collapse_amendments([{**f, "client_id": None}])

    def test_issue_and_chamber_attribution(self):
        row = version("Q1", "x", "2026-04-18T10:30:00Z", "AI", expenses="20000.00")
        row["activities"].append({"description": "Tax", "entities": ["SENATE"]})
        result = annotate(row, {})
        self.assertTrue(result["lobbied_senate"])
        self.assertFalse(result["ai_contact_senate"])
        self.assertEqual(quarter_total([result, {"amount_kind": "income", "amount": 5000}]), (20000, "expenses", 1))
        self.assertEqual(quarter_total([{"amount_kind": None, "amount": None}])[2], 0)

    def test_amount_status(self):
        self.assertEqual(amount_status({"expenses": "0.00"}, None), "zero")
        self.assertEqual(amount_status({}, None), "undisclosed")
        self.assertEqual(amount_status({}, 'Less than $5,000</td><td><input checked>'), "below-threshold")

    def test_unambiguous_link_and_empty_api(self):
        house = {"signed": "2026-10-20T17:29:12", "filing_type": "Q3", "client_name": "Client",
                 "registrant_name": "Firm", "expenses": None, "income": "60000.00", "house_document": "11",
                 "senate_id_raw": "123-42", "activities": [{"code": "SCI", "description": "AI"}]}
        api = {"filing_uuid": "00000000-0000-0000-0000-000000000001", "dt_posted": "2026-10-20T17:29:12-04:00",
               "filing_type": "Q3", "client_name": "Client", "registrant_name": "Firm", "income": "60000", "activities": []}
        self.assertIs(choose(house, [api]), api)
        self.assertIsNone(choose(house, [api, {**api, "filing_uuid": "another"}]))
        with patch("scripts.ingest_lda.get_print", return_value=None):
            self.assertIsNone(reconcile(house, None, api, True)[0])
        with patch("scripts.ingest_lda.get_print", return_value="LD-2"), patch(
                "scripts.ingest_lda.printed_pages", return_value=house["activities"]):
            report, error = reconcile(house, None, api, True)
            self.assertIsNone(error)
            self.assertEqual(report["activity_source"], "house+print")

    def test_anonymous_cold_start_retries_truncated_body(self):
        body = b'{"count":1,"results":[{"filing_uuid":"ok"}],"next":null}'
        with tempfile.TemporaryDirectory() as temp, patch.object(lda_sources, "API", Path(temp)), \
                patch.object(lda_sources, "API_KEY", None), patch.object(lda_sources, "reserve_request") as reserve, \
                patch("urllib.request.urlopen") as fetch, patch("time.sleep") as wait:
            fetch.return_value.__enter__.return_value.read.side_effect = [IncompleteRead(b'{"count":'), body]
            result = lda_sources.posted(date(2026, 12, 1), date(2026, 12, 1))
            self.assertEqual(result, [{"filing_uuid": "ok"}])
            self.assertEqual(reserve.call_count, 2)
            self.assertIsNone(fetch.call_args.args[0].get_header("Authorization"))
            wait.assert_called_once()
            self.assertEqual(json.loads(next(Path(temp).glob("*.json")).read_text())["data"], json.loads(body))

    def test_incomplete_page_does_not_succeed(self):
        with tempfile.TemporaryDirectory() as temp, patch.object(lda_sources, "API", Path(temp)), patch.object(
                lda_sources, "request", return_value=(json.dumps({"count": 2, "results": [{"filing_uuid": "a"}],
                                                                  "next": None}).encode(), None)):
            with self.assertRaises(ValueError):
                lda_sources.posted(date(2026, 12, 1), date(2026, 12, 1))
            record = json.loads(next(Path(temp).glob("*.json")).read_text())
            self.assertIn("filing_dt_posted_before=2026-12-02", record["url"])
            self.assertNotIn("client_name", record["url"])

    def test_repair_only_illegal_xml_controls(self):
        doc, repaired = parse(b"<root>A&#x1F;B</root>")
        self.assertTrue(repaired)
        self.assertEqual(doc.text, "A B")

    def test_ld203_versions_do_not_collapse_different_people(self):
        original = {"periodId": "2026-h1", "registrantId": "12", "houseRegId": "01", "role": "lobbyist",
                    "filer": "A", "houseDocument": "1", "postedLocal": "2026-07-01", "amended": False,
                    "noContributions": False, "items": [{"amount": 500}]}
        changed = {**original, "houseDocument": "2", "postedLocal": "2026-07-02", "amended": True,
                   "noContributions": True, "items": []}
        other = {**original, "houseDocument": "3", "filer": "B"}
        rows, held = latest_reports([original, changed, other])
        self.assertEqual(held, [])
        self.assertEqual({r["houseDocument"] for r in rows}, {"2", "3"})
        self.assertEqual(rows[0]["replaces"], ["1"])
        self.assertEqual(len(latest_reports([original, original])[1]), 2)

    def test_explicit_client_selection_survives_sparse_replay(self):
        # An outside firm can report expenses, and the raw House checkbox can
        # disagree with the LDA client identity.
        row = {"client_name": "Client", "registrant_name": "Wolf", "self_filed": True,
               "income": None, "expenses": "15000", "activities": [], "senate_id_raw": "12-300"}
        previous = {"filing_uuid": "ff1df268-82fc-463f-baba-ebb63c9fa59c",
                    "client_name": "Client", "registrant_name": "Wolf", "self_filed": False,
                    "dt_posted": "2026-11-11T19:20:09-05:00"}
        report, error = reconcile(row, previous, None, True)
        self.assertIsNone(error)
        self.assertFalse(report["self_filed"])
        self.assertEqual(report["registrant_id"], 12)
        self.assertIsNone(report["client_id"])

    def test_prior_registration_link_requires_same_issue(self):
        from scripts.ingest_lda import registration_links
        original = dict(houseDocument="1", signedLocal="2026-01-15T10:00:00", formType="RA",
                        specificIssues="AI policy", documentUrl="https://lda.gov/")
        unchanged = {**original, "documentUrl": None}
        changed = {**original, "specificIssues": "AI safety"}
        registration_links([unchanged, changed], [], [original])
        self.assertEqual(unchanged["documentUrl"], original["documentUrl"])
        self.assertIsNone(changed["documentUrl"])

    def test_missing_senate_filing_holds_until_superseded(self):
        from scripts.ingest_lda import delta_issues
        report = version("Q1", "one", "2026-04-18T10:30:00-04:00", "AI",
                         client_name="Client", registrant_name="Firm")
        first = ["1", "2026-04-18T10:30:00", "1001", "12", "CLIENT", "FIRM"]
        later = ["1", "2026-04-19T10:30:00", "1002", "12", "CLIENT", "FIRM"]
        self.assertTrue(delta_issues({"history": [first]}, [report], set(), "2026-04-17"))
        self.assertFalse(delta_issues({"history": [first]}, [report], {"one"}, "2026-04-17"))
        self.assertFalse(delta_issues({"history": [first, later]}, [report], set(), "2026-04-17"))

    def test_old_links_are_restored_on_return(self):
        from scripts.build_snapshot import retired_profiles
        withdrawn = dict(companySlug="client", companyName="Client", orgType="other", registrantName="Wolf",
                         clientName="Client", selfFiled=False, uuid="old", periodId="2026-q1")
        inactive = retired_profiles({"filings": []}, [withdrawn], {})
        self.assertEqual(inactive["companies"][0]["slug"], "client")
        self.assertEqual(inactive["firms"][0]["slug"], "wolf")
        self.assertEqual(retired_profiles({"filings": [withdrawn]}, [], inactive), {"companies": [], "firms": []})

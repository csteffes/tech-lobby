import json
import sys
import tempfile
import unittest
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from quote_claims import claims, valid
from refresh import archive, swap, record_core, selected, command_env, API_KEYS
from types import SimpleNamespace
from regulations import pages
from release import due, close_ready, plan, shift, identity, inventory, validate_core
from source_io import DATA, save
from verify_quotes import VisibleText, locate, check, extract
from unittest.mock import patch


class CalendarTests(unittest.TestCase):
    def test_collectors_only_receive_their_own_credentials(self):
        env = {**dict.fromkeys(API_KEYS, "fixture"), "R2_SECRET_ACCESS_KEY": "private", "PATH": "/bin"}
        self.assertEqual(command_env(env, ["npm", "run", "network:insights"]), {"PATH": "/bin"})
        self.assertEqual(set(command_env(env, [sys.executable, "-B", "scripts/ingest_lda.py"])),
                         {"PATH", "LDA_API_KEY"})
        self.assertEqual(set(command_env(env, [sys.executable, "-B", "scripts/legiscan.py"])),
                         {"PATH", "LEGISCAN_API_KEY"})

    def test_rollover_and_holidays(self):
        self.assertEqual(shift("2026-q4", 1), "2027-q1")
        self.assertEqual(due("2026-q4"), date(2027, 1, 20))
        self.assertEqual(due("2026-q4", True), date(2027, 2, 1))
        self.assertEqual(due("2024-q4"), date(2025, 1, 21))
        self.assertEqual(due("2025-q1"), date(2025, 4, 21))
        self.assertEqual(plan(date(2027, 1, 1), "2026-q3")["cycle"], 2028)
        self.assertIn("2026-q4", plan(date(2027, 4, 20), "2026-q4")["rechecks"])

    def test_two_distinct_closes(self):
        checks = {}
        coverage = dict(throughPeriod="2026-q4", status="reconciled", checkedAt="2027-01-27",
                        periods=[dict(published=1400, sha256="example")])
        now = datetime(2027, 1, 27, 10, tzinfo=timezone.utc)
        p = plan(now.date(), "2026-q3")
        self.assertFalse(close_ready(p, checks, now - timedelta(hours=23), coverage))
        self.assertFalse(close_ready(p, checks, now, coverage))
        self.assertTrue(close_ready(p, checks, now + timedelta(hours=1), coverage))
        self.assertFalse(close_ready(p, checks, now, {**coverage, "status": "review"}))
        self.assertFalse(close_ready(p, checks, now, {**coverage, "checkedAt": "2027-01-20"}))

    def test_historical_hold_cannot_substitute_for_live_new_quarter_or_postings(self):
        now = datetime(2027, 1, 27, 12, tzinfo=timezone.utc)
        p = plan(now.date(), "2026-q3")
        newest = dict(id="2026-q4", published=1200, sha256="file", checkedAt=p["asOf"])
        old = dict(id="2025-q2", checkedAt="2026-12-27", fallback="missing-from-house-manifest")
        coverage = dict(throughPeriod="2026-q4", status="reconciled", checkedAt=old["checkedAt"],
                        periods=[old, newest], apiWindow={"through": p["asOf"]})
        checks = {}
        self.assertFalse(close_ready(p, checks, now - timedelta(days=1), coverage))
        self.assertTrue(close_ready(p, checks, now, coverage))
        for override in ({"periods": [old, dict(newest, fallback="missing")]},
                         {"periods": [old, dict(newest, checkedAt="2027-01-26")]},
                         {"apiWindow": {"through": "2027-01-26"}}):
            self.assertFalse(close_ready(p, checks, now, {**coverage, **override}))

    def test_partial_core_keeps_healthy_checks_and_previous_period(self):
        now = datetime(2027, 1, 27, 12, tzinfo=timezone.utc)
        p = plan(now.date(), "2026-q3")
        args = SimpleNamespace(offline=False, as_of=now.date())
        env, jobs, failures = {}, {"lobbying": {"success": "2027-01-24"}}, []
        record_core(dict(votes=True, lobbying=False), None, None, env, args,
                    p, {}, now, jobs, failures, [])
        self.assertEqual(env["LOBBIED_THROUGH"], "2026-q3")
        self.assertEqual(failures, ["lobbying"])
        self.assertEqual(jobs["lobbying"]["success"], "2027-01-24")
        self.assertEqual(jobs["lobbying"]["status"], "stale")
        self.assertEqual(jobs["votes"]["status"], "checked")

    def test_state_and_monthly_refresh_catch_up(self):
        now = date(2027, 2, 4)
        args = SimpleNamespace(as_of=now, offline=False, only=None, mode="daily")
        p = plan(now, "2026-q4")
        jobs = dict(states={"success":"2027-01-29"}, complete={"success":"2027-02-02"})
        self.assertNotIn("states", selected(args, p, jobs))
        jobs["states"]["success"] = "2027-01-28"
        self.assertIn("states", selected(args, p, jobs))
        jobs["complete"]["success"] = "2027-01-16"
        self.assertIn("states", selected(args, p, jobs))

    def test_existing_archive_has_unique_quarterly_series(self):
        snap = validate_core(DATA)
        for f in snap["filings"]:
            if f["amountStatus"] in ("below-threshold", "undisclosed"):
                self.assertIsNone(f["amount"])
        self.assertEqual(len(snap["filings"]), snap["filingCount"])

    def test_rehearse_restore_and_reject_parallel_edits(self):
        with tempfile.TemporaryDirectory() as root:
            a, b, original = (Path(root) / d for d in ("data", "candidate", "prior"))
            for d, n in ((a, 1), (original, 1), (b, 2)):
                save(d / "snapshot.json", {"value": n})
            key = identity(inventory(a))
            swap(b, a, key)
            self.assertEqual(inventory(a), inventory(b))
            with self.assertRaises(RuntimeError):
                swap(original, a, key)
            swap(original, a, identity(inventory(a)))
            self.assertEqual(identity(inventory(a)), key)


class EvidenceTests(unittest.TestCase):
    def test_subscription_preview_never_replaces_a_verified_claim_with_a_fresh_check(self):
        url = "https://www.washingtonexaminer.com/policy/example/"
        prior = dict(status="found", url=url, sha256="a"*64, spans=[[1, 4]], verifiedAt="2026-12-20")
        meta = dict(sha256="b"*64, checkedAt="2026-12-28")
        prompt = "Digital subscriber? Subscribe for full access to Washington Examiner. Get Unlimited Access"
        doc = {url: (meta, ["An accessible first line. " + prompt])}
        self.assertEqual(check("earlier passage", [url], prior, doc), {**prior, "availability": "unreachable"})
        self.assertEqual(check("earlier passage", [url], {}, doc)["status"], "unreachable")
        self.assertEqual(check("accessible first line", [url], {}, doc)["verifiedAt"], meta["checkedAt"])
        doc[url] = (meta, ["Revised full text. Get Unlimited Access"])
        self.assertEqual(check("earlier passage", [url], prior, doc)["status"], "missing")

    def test_federal_register_full_text_requires_the_requested_notice(self):
        url = "https://www.federalregister.gov/documents/full_text/text/2026/06/05/2026-11415.txt"
        for number, expected in (("2026-11415", "missing"), ("2026-20321", "unreachable"), ("", "unreachable")):
            text = ("<pre>" + "Other passage. " * 10 + "[FR Doc. " + number + "]</pre>").encode()
            with patch("verify_quotes.fetch", return_value=(text, {})):
                self.assertEqual(check("former text", [url], {}, {url: extract(url, False)})["status"], expected)

    def test_access_screen_is_distinct_from_a_removed_passage(self):
        url = "https://example.org/article"
        prior = dict(status="found", url=url, sha256="a"*64, spans=[[1, 4]], verifiedAt="2026-12-20")
        for title, accessible in (("Just a moment...", False), ("Article", True)):
            body = f"<title>{title}</title><article>{'Different text ' * 20}</article>".encode()
            with patch("verify_quotes.fetch", return_value=(body, {})):
                docs = {url: extract(url, False)}
            self.assertEqual(check("earlier passage", [url], {}, docs)["status"],
                             "missing" if accessible else "unreachable")
            hit = check("earlier passage", [url], prior, docs)
            self.assertEqual(hit["status"], "missing" if accessible else "found")
            if not accessible:
                self.assertEqual(hit["availability"], "unreachable")
                self.assertEqual(hit["verifiedAt"], prior["verifiedAt"])

    def test_proof_cannot_move_between_records_or_sides(self):
        side = dict(text="specific words", source={"url": "https://example.org/source"})
        record = {"id": "a", "left": side, "right": {**side, "source": {"url": "https://example.org/other"}}}
        targets = list(claims("comparisons", record))
        self.assertEqual(len(targets), 2)
        self.assertNotEqual(targets[0][0], targets[1][0])
        self.assertNotEqual(targets[0][0], next(claims("comparisons", {**record, "id": "b"}))[0])
        proof = dict(status="found", url=side["source"]["url"], sha256="a"*64, spans=[[0, 9]], verifiedAt="2026-12-26")
        self.assertTrue(valid(proof, targets[0][2]))
        self.assertFalse(valid(proof, targets[1][2]))
        self.assertFalse(valid({}, targets[0][2]))
        held = check(side["text"], targets[0][2], proof, {proof["url"]: ({}, [])})
        self.assertEqual(held["availability"], "unreachable")
        self.assertEqual(held["verifiedAt"], proof["verifiedAt"])

    def test_passage_order_page_and_hidden_text(self):
        parser = VisibleText()
        parser.feed("<p>works</p><script>invented</script>")
        self.assertEqual(parser.parts, ["works"])
        self.assertFalse(locate("a ... b", "b then a", "https://example.org/"))
        self.assertFalse(locate("first", "first\fsecond", "https://example.org/#page=2"))


class CursorTests(unittest.TestCase):
    def test_inclusive_cursor_handles_duplicates(self):
        calls = []
        def example(_, params):
            calls.append(params.copy())
            start = 2 if "filter[lastModifiedDate][ge]" in params else 0
            ids = [("a","b"), ("c","d"), ("d","e"), ("f",)][start+params["page[number]"]-1]
            return dict(data=[dict(id=x, attributes=dict(lastModifiedDate="2025-01-10T13:00:00Z"))
                              for x in ids], meta={"totalElements": 6})
        self.assertEqual(len(pages(example, "comments", {}, 2, 2)), 6)
        self.assertEqual(calls[2]["filter[lastModifiedDate][ge]"], "2025-01-10 08:00:00")

    def test_repeated_page_stops(self):
        def repeated(*_):
            return {"data": [{"id": "a"}], "meta": {"totalElements": 3}}
        with self.assertRaises(ValueError):
            pages(repeated, "comments", {}, 1, 2)

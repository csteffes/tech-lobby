"""Number reuse, coverage, query limits and publication checks for LegiScan."""
import json
import tempfile
import unittest
from copy import deepcopy
from datetime import date
from pathlib import Path
from unittest.mock import patch

from scripts import legiscan as ls


def bill(state="CA", identity=12, title="Machine learning in schools", **changes):
    item = dict(bill_id=identity, number="AB1", title=title, description="",
                status="1", last_action="Referred", last_action_date="2026-05-19",
                url=f"https://legiscan.com/{state}/bill/AB1/2026")
    return {**item, **changes}


def api(key, operation, **params):
    if operation == "getSessionList":
        return {"sessions": [
            dict(session_id=2000, year_start=2023, year_end=2024),
            dict(session_id=ls.STATES.index(params["state"]) + 1, year_start=2025, year_end=2026,
                 session_title="2025–2026 Regular Session"),
        ]}
    sid = int(params["id"])
    state = ls.STATES[sid - 1]
    second = bill(state, sid * 10 + 1, number="AB2", url=f"https://legiscan.com/{state}/bill/AB2/2026")
    return {"masterlist": {"session": {"session_id": sid}, "0": bill(state, sid * 10), "1": second}}


class StateBillTests(unittest.TestCase):
    def test_term_evidence_and_distinct_session_ids(self):
        session = {"id": "2", "state": "CA"}
        self.assertIsNone(ls.measure(bill(title="Legislative affairs and AI/AN services"), session))
        item = bill(title="Civil rights", description="context " * 200 + "automated decision-making",
                    last_action_date="0000-00-00", status=0)
        row = ls.measure(item, session)
        self.assertIn("automated decision-making", row["description"])
        self.assertLessEqual(len(row["description"]), 602)
        self.assertIsNone(row["lastActionDate"])
        self.assertEqual(row["status"], "Pre-introduction")
        self.assertNotIn("position", row)
        self.assertNotIn("spending", row)
        other = ls.measure(bill(identity=18), dict(session, id="3"))
        self.assertEqual(other["number"], row["number"])
        self.assertNotEqual(other["id"], row["id"])
        self.assertNotEqual(other["sessionId"], row["sessionId"])
        with self.assertRaises(ValueError):
            ls.screen([item, item], session)
        with self.assertRaises(ValueError):
            ls.screen({"session": {"session_id": 3}}, session)

    @patch.object(ls, "request", side_effect=api)
    def test_year_rollover_archives_closed_sessions_once_without_more_api_calls(self, request):
        previous = ls.collect("placeholder", date(2026, 12, 28))
        old = dict(id="999", state="AK", name="2025 Special Session", yearStart=2025, yearEnd=2025, examined=42)
        record = ls.measure(bill("AK", 9990, last_action_date="2025-05-01",
                                 url="https://legiscan.com/AK/bill/AB1/2025"), old)
        previous["sessions"].append(old)
        previous["records"].append(record)
        ls.validate(previous)
        request.reset_mock()
        with tempfile.TemporaryDirectory() as directory, patch.object(ls, "USAGE", Path(directory) / "usage.json"), \
                patch.object(ls, "today", return_value=date(2027, 1, 4)):
            path = Path(directory) / "states.json"
            ls.save(path, previous)
            ls.refresh(path, "placeholder")
            first = ls.read(path)
        self.assertEqual(request.call_count, 2 * 51)
        expected = dict(old, archivedCheckedAt="2026-12-28")
        self.assertIn(expected, first["sessions"])
        self.assertEqual(first["records"].count(record), 1)
        again = ls.collect("placeholder", date(2027, 1, 11), previous=first)
        ls.validate(again, first)
        self.assertEqual(again["sessions"], first["sessions"])
        self.assertEqual(again["records"], first["records"])
        lost = deepcopy(again)
        lost["records"].remove(record)
        with self.assertRaisesRegex(ValueError, "Archived LegiScan records"):
            ls.validate(lost, first)
        lost["sessions"].remove(expected)
        with self.assertRaisesRegex(ValueError, "coverage fell"):
            ls.validate(lost, first)
        # Historical records must never make a missing active state look current.
        missing = deepcopy(again)
        missing["sessions"] = [s for s in missing["sessions"] if s["id"] != "1"]
        missing["records"] = [r for r in missing["records"] if r["sessionId"] != "1"]
        with self.assertRaisesRegex(ValueError, "Insufficient national"):
            ls.validate(missing)
        stale = deepcopy(again)
        next(s for s in stale["sessions"] if s["id"] == "999")["archivedCheckedAt"] = "2027-01-11"
        with self.assertRaisesRegex(ValueError, "Invalid archived session"):
            ls.validate(stale)

    @patch.object(ls, "request", side_effect=api)
    def test_national_scan_and_rollback(self, request):
        snapshot = ls.collect("placeholder", date(2026, 6, 1))
        self.assertEqual(request.call_count, 2 * 51)
        self.assertEqual(len(snapshot["records"]), 102)
        self.assertIn("DC", snapshot["jurisdictions"])
        self.assertNotIn("US", snapshot["jurisdictions"])
        ls.validate(snapshot)
        for url in ("https://legiscan.com/US/bill/AB1/2026", "https://legiscan.com/AK/bill/A/2026?key=example",
                    "https://legiscan.com.example.com/AK/bill/A/2026"):
            bad = deepcopy(snapshot)
            bad["records"][0]["url"] = url
            with self.assertRaises(ValueError):
                ls.validate(bad, snapshot)
        old = deepcopy(snapshot)
        old["sessions"][4]["examined"] = 1000
        with self.assertRaisesRegex(ValueError, "coverage fell"):
            ls.validate(snapshot, old)
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "state-bills.json"
            ls.save(output, snapshot)
            original = output.read_bytes()
            with patch.object(ls, "collect", return_value=dict(snapshot, records=[])):
                with self.assertRaises(ValueError):
                    ls.refresh(output, "placeholder")
            self.assertEqual(output.read_bytes(), original)

    def test_no_refresh_preserves_dates_and_never_sends_requests(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(ls, "request") as request:
            path = Path(directory) / "state-bills.json"
            with self.assertRaisesRegex(ValueError, "unconfigured"):
                ls.refresh(path, "")
            path.write_bytes(ls.OUTPUT.read_bytes())
            ls.refresh(path, "placeholder", offline=True)
            ls.refresh(path, "")
            self.assertEqual(path.read_bytes(), ls.OUTPUT.read_bytes())
            request.assert_not_called()

    def test_budgets_reset_on_calendar_boundaries(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "usage.json"
            ls.save(path, {"2026-05-01": ls.DAILY_LIMIT})
            with self.assertRaises(ValueError):
                ls.reserve(path, "2026-05-01")
            ls.save(path, {"2026-05-01": ls.MONTHLY_LIMIT})
            with self.assertRaises(ValueError):
                ls.reserve(path, "2026-05-02")
            ls.reserve(path, "2026-06-01")
            self.assertEqual(ls.read(path), {"2026-06-01": 1})

    @patch.object(ls, "request", side_effect=api)
    def test_archive_retry_reuses_only_a_valid_same_day_national_scan(self, request):
        day = date(2026, 6, 1)
        snapshot = ls.collect("placeholder", day)
        with tempfile.TemporaryDirectory() as directory, patch.object(ls, "today", return_value=day), \
                patch.object(ls, "datetime") as clock, patch.object(ls, "collect", return_value=snapshot) as collect, \
                patch.object(ls, "USAGE", Path(directory) / "usage.json"):
            clock.now.return_value.date.return_value = day
            path = Path(directory) / "states.json"
            ls.save(path, snapshot)
            ls.save(ls.USAGE, {day.isoformat(): ls.DAILY_LIMIT - 1})
            ls.refresh(path, "placeholder")
            collect.assert_not_called()
            self.assertEqual(ls.read(path), snapshot)
            ls.save(path, {**snapshot, "records": []})
            with self.assertRaises(ValueError):
                ls.refresh(path, "placeholder")
            ls.save(path, {**snapshot, "checkedAt": "2026-05-31"})
            ls.refresh(path, "placeholder")
            collect.assert_called_once()
            ls.save(ls.USAGE, {day.isoformat(): 0})
            ls.refresh(path, "placeholder")
            self.assertEqual(collect.call_count, 2)

    def test_rejected_requests_consume_quota_without_persisting_credentials(self):
        token = "EXAMPLE_DO_NOT_CACHE"
        with tempfile.TemporaryDirectory() as directory, patch.object(ls.time, "sleep"), \
                patch.object(ls.http.client, "HTTPSConnection") as conn, \
                patch.object(ls, "USAGE", Path(directory) / "usage.json"):
            response = conn.return_value.getresponse.return_value
            for status in (200, 302):
                response.status = status
                response.read.return_value = json.dumps({"status": "ERROR", "alert": token}).encode()
                with self.assertRaises(RuntimeError) as error:
                    ls.request(token, "getSessionList", state="CA")
                self.assertNotIn(token, str(error.exception))
            self.assertEqual(conn.return_value.request.call_count, 2)
            self.assertEqual(sum(ls.read(ls.USAGE).values()), 2)
            for file in Path(directory).iterdir():
                self.assertNotIn(token, file.name + file.read_text())

    @patch.object(ls, "request", side_effect=api)
    def test_repeated_runs_observe_daily_and_hourly_limits(self, request):
        with tempfile.TemporaryDirectory() as directory, patch.object(ls.time, "time", return_value=1000) as clock:
            def run():
                return ls.collect("fixture-secret", date(2026, 6, 1), Path(directory))
            first = run()
            self.assertEqual(first, run())
            self.assertEqual(request.call_count, 102)
            clock.return_value += 3601
            self.assertEqual(first, run())
            self.assertEqual(request.call_count, 153)
            clock.return_value += 86400
            self.assertEqual(first, run())
            self.assertEqual(request.call_count, 255)
            for path in Path(directory).glob("*.json"):
                self.assertNotIn("fixture-secret", path.read_text())

    def test_transient_errors_retry_within_budget(self):
        with patch.object(ls, "reserve") as reserve, patch.object(ls.time, "sleep"), \
                patch.object(ls.http.client, "HTTPSConnection") as conn:
            response = conn.return_value.getresponse.return_value
            response.status = 503
            with self.assertRaisesRegex(RuntimeError, "three attempts"):
                ls.request("example", "getSessionList")
            self.assertEqual(reserve.call_count, 3)
            response.status = 200
            response.read.return_value = b'{"status": "OK", "sessions": []}'
            conn.return_value.request.side_effect = [TimeoutError(), None]
            self.assertEqual(ls.request("example", "getSessionList")["sessions"], [])
            self.assertEqual(reserve.call_count, 5)

"""Read-only budget monitor and S3 permit, with synthetic API responses."""
import os
import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import r2_budget as budget

NOW = datetime(2026, 12, 20, 1, tzinfo=timezone.utc)


@patch.dict(os.environ, {"R2_ACCOUNT_ID": "a" * 32, "CF_NOTIFICATIONS_READ_TOKEN": "notify",
                         "GH_TOKEN": "actions", "GITHUB_RUN_ID": "12", "GITHUB_RUN_ATTEMPT": "1",
                         "GITHUB_EVENT_NAME": "workflow_dispatch"}, clear=True)
class BudgetTests(unittest.TestCase):
    def setUp(self):
        self.workflow = dict(id=123, path=budget.WORKFLOW_PATH, state="active")
        self.last = dict(id=11, workflow_id=123, run_number=7, run_attempt=1, head_branch="main",
                         status="completed", conclusion="success", event="schedule",
                         created_at=(NOW - timedelta(hours=4)).isoformat())
        self.current = dict(self.last, id=12, run_number=8, status="in_progress",
                            event="workflow_dispatch", conclusion=None)
        self.runs = [self.last]
        self.policy = dict(enabled=True, id="threshold", alert_type="billing_budget_alert",
                           filters={"total_spend_dollars": ["5"]},
                           mechanisms={"email": [{"id": "test@example.org"}]})
        self.policies = dict(success=True, result=[self.policy])
        self.history = dict(success=True, result=[], result_info={"total_count": 0})
        self.api = self.enterContext(patch.object(budget, "get_json", side_effect=self.fetch))
        self.enterContext(patch.object(budget, "datetime", wraps=datetime)).now.return_value = NOW
        self.enterContext(patch.object(budget.time, "sleep"))

    def fetch(self, host, path, token):
        if host == "api.github.com":
            self.assertEqual(token, "actions")
            self.assertTrue(path.startswith("/repos/csteffes/tech-lobby/actions/workflows/r2-budget.yml"))
            if "/runs?" in path:
                self.assertNotIn("status=", path)
                return {"workflow_runs": self.runs}
            return self.workflow
        self.assertEqual(host, "api.cloudflare.com")
        self.assertEqual(token, "notify")
        self.assertIn("/accounts/" + "a" * 32 + "/alerting/v3/", path)
        if path.endswith("/policies"):
            return self.policies
        self.assertIn("/history?since=2026-11-22T01:00:00Z", path)
        return self.history

    def send_alert(self, kind="billing_budget_alert", policy_id="higher"):
        self.history.update(result=[dict(alert_type=kind, policy_id=policy_id, sent=False)],
                            result_info={"total_count": 1})

    def test_live_check_and_normal_renewal(self):
        budget.check()
        self.runs.insert(0, self.current)
        budget.check(monitor=True)
        self.assertEqual(self.api.call_count, 8)

    def test_five_dollar_alert_blocks_monitors_and_clients_even_after_rename(self):
        self.send_alert(policy_id="threshold")
        with self.assertRaisesRegex(budget.BudgetBlocked, "usage alert"):
            budget.BudgetGuard()()
        self.runs.insert(0, self.current)
        with self.assertRaisesRegex(budget.BudgetBlocked, "usage alert"):
            budget.check(monitor=True)

    def test_also_stop_on_higher_thresholds_legacy_alerts_and_policy_match(self):
        for kind, key in [("billing_budget_alert", "higher"), ("billing_usage_alert", "old"),
                          ("changed_name", "threshold")]:
            self.send_alert(kind, key)
            with self.assertRaisesRegex(budget.BudgetBlocked, "usage alert"):
                budget.check()

    def test_disabled_wrong_or_undeliverable_policy(self):
        for fields in [dict(enabled=False), dict(enabled=1), dict(mechanisms={}), dict(id=""),
                       dict(filters={"total_spend_dollars": ["15"]}), dict(alert_type="other")]:
            self.policies["result"] = [dict(self.policy, **fields)]
            with self.assertRaises(budget.BudgetBlocked):
                budget.check()

    def test_no_silent_partial_history_or_error(self):
        for result in [None, {}, dict(success=False), dict(errors=["API failure"]), dict(result=None),
                       dict(result_info={"total_count": 1}), dict(result_info={}),
                       dict(result_info={"total_count": 0, "page": 2}),
                       dict(result=[{}], result_info={"total_count": 1})]:
            self.history = result
            with self.assertRaises(budget.BudgetBlocked):
                budget.check()

    def test_null_history_requires_explicit_agreeing_zero_counts(self):
        self.history.update(result=None, result_info=dict(count=0, total_count=0, page=1))
        budget.check()
        for totals in [dict(count=1, total_count=0), dict(count=0, total_count=2),
                       dict(count=0), dict(total_count=0), dict(count=False, total_count=False)]:
            self.history["result_info"] = totals
            with self.assertRaises(budget.BudgetBlocked):
                budget.check()
        self.history = dict(success=True, result_info=dict(count=0, total_count=0))
        with self.assertRaises(budget.BudgetBlocked):
            budget.check()

    def test_no_stale_in_progress_or_untrusted_permits(self):
        for fields in [dict(status="in_progress"), dict(conclusion="failure"), dict(conclusion="skipped"),
                       dict(run_attempt=2), dict(workflow_id=55), dict(head_branch="side"),
                       dict(event="pull_request"), dict(created_at=(NOW - budget.PERMIT).isoformat()),
                       dict(created_at=(NOW + timedelta(seconds=1)).isoformat()), dict(created_at="invalid")]:
            self.runs = [dict(self.last, **fields), self.last]
            with self.assertRaises(budget.BudgetBlocked):
                budget.check()
        self.runs = []
        with self.assertRaises(budget.BudgetBlocked):
            budget.check()

    def test_latch_survives_history_expiry_and_missed_or_deleted_run(self):
        self.runs.insert(0, self.current)
        for fields in [dict(conclusion="failure"), dict(run_number=6),
                       dict(created_at=(NOW - timedelta(days=32)).isoformat())]:
            self.runs[1] = dict(self.last, **fields)
            with self.assertRaises(budget.BudgetBlocked):
                budget.check(monitor=True)

    def test_arm_requires_new_manual_dispatch_and_still_reads_alerts(self):
        self.runs = [self.current]
        os.environ["BUDGET_ACTION"] = "arm"
        budget.check(monitor=True)
        for setting in [dict(GITHUB_RUN_ATTEMPT="2"), dict(GITHUB_EVENT_NAME="schedule"),
                        dict(GITHUB_RUN_ID="11"), dict(BUDGET_ACTION="check")]:
            with patch.dict(os.environ, setting), self.assertRaises(budget.BudgetBlocked):
                budget.check(monitor=True)
        self.send_alert()
        with self.assertRaisesRegex(budget.BudgetBlocked, "usage alert"):
            budget.check(monitor=True)

    def test_explicit_stop_or_disabled_workflow(self):
        self.runs.insert(0, self.current)
        os.environ["BUDGET_ACTION"] = "stop"
        with self.assertRaises(budget.BudgetBlocked):
            budget.check(monitor=True)
        self.workflow["state"] = "disabled_manually"
        self.runs = [self.last]
        with self.assertRaises(budget.BudgetBlocked):
            budget.check()

    def test_api_failure_or_missing_secret_is_closed_without_disclosure(self):
        self.api.side_effect = TimeoutError("private details")
        with self.assertRaises(budget.BudgetBlocked) as error:
            budget.check()
        self.assertNotIn("private", str(error.exception))
        self.api.side_effect = self.fetch
        del os.environ["CF_NOTIFICATIONS_READ_TOKEN"]
        with self.assertRaises(budget.BudgetBlocked):
            budget.check()

    def test_alert_mid_transfer_expires_permission_and_stays_closed(self):
        guard = budget.BudgetGuard()
        with patch.object(budget.time, "monotonic", return_value=0) as clock:
            guard()
            self.send_alert()
            clock.return_value = 59
            guard()
            self.assertEqual(self.api.call_count, 4)
            clock.return_value = 60
            with self.assertRaisesRegex(budget.BudgetBlocked, "usage alert"):
                guard(request=None)
            self.history.update(result=[], result_info={"total_count": 0})
            clock.return_value = 121
            with self.assertRaises(budget.BudgetBlocked):
                guard()
            self.assertEqual(self.api.call_count, 8)

    def test_http_errors_are_bounded_and_redirects_are_never_followed(self):
        with patch.object(budget.http.client, "HTTPSConnection") as client:
            response = client.return_value.getresponse.return_value
            response.status = 302
            with self.assertRaises(budget.BudgetBlocked):
                self.original_get("api.cloudflare.com", "/", "notify")
            self.assertEqual(client.call_count, 1)
            response.status = 503
            with self.assertRaises(budget.BudgetBlocked):
                self.original_get("api.cloudflare.com", "/", "notify")
            self.assertEqual(client.call_count, 4)

    original_get = staticmethod(budget.get_json)

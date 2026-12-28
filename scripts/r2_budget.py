"""Fail closed before R2 transfers. Only the budget workflow can renew permission."""
from __future__ import annotations

import http.client
import json
import os
import re
import time
from datetime import datetime, timedelta, timezone

REPO = "csteffes/tech-lobby"
WORKFLOW = "r2-budget.yml"
WORKFLOW_PATH = ".github/workflows/" + WORKFLOW
BUDGET = "billing_budget_alert"
HISTORY_DAYS = 28  # shorter than Cloudflare Free retention, much longer than a permit
PERMIT = timedelta(hours=24)
RECHECK_SECONDS = 60


class BudgetBlocked(RuntimeError):
    """Messages are fixed strings. Never print HTTP bodies or request parameters."""


def get_json(host, path, token):
    # Fixed HTTPS destinations. Never follow redirects with either credential.
    headers = {"User-Agent": "lobbied-archive-monitor", "Cache-Control": "no-cache",
               "Accept": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    for attempt in range(3):
        conn = http.client.HTTPSConnection(host, timeout=8)
        try:
            conn.request("GET", path, headers=headers)
            response = conn.getresponse()
            if response.status == 200:
                data = json.loads(response.read(4_000_000))
                if isinstance(data, dict):
                    return data
                break
            if response.status < 500 and response.status != 429:
                break
        except (OSError, http.client.HTTPException, ValueError):
            pass
        finally:
            conn.close()
        if attempt < 2:
            time.sleep(1 + attempt)
    raise BudgetBlocked(f"Cannot verify {host} response.")


def notification_rows(resource):
    account = os.environ.get("R2_ACCOUNT_ID", "").strip()
    token = os.environ.get("CF_NOTIFICATIONS_READ_TOKEN", "").strip()
    if not re.fullmatch("[a-f0-9]{32}", account) or not token:
        raise BudgetBlocked("Notifications configuration missing.")
    data = get_json("api.cloudflare.com", f"/client/v4/accounts/{account}/alerting/v3/{resource}", token)
    history = resource.startswith("history")
    source = "history" if history else "policies"
    if data.get("success") is not True or data.get("errors") or "result" not in data:
        raise BudgetBlocked(f"Unsuccessful Cloudflare {source} response.")
    rows = data["result"]
    if history:
        # The account has just a few policies. Deny instead of overlooking another page.
        info = data.get("result_info")
        if not isinstance(info, dict) or type(info.get("total_count")) is not int:
            raise BudgetBlocked("Missing notification history totals.")
        # Cloudflare can serialize an empty history as null. Require two
        # explicit zero counts before treating that as an empty list.
        if (rows is None and info["total_count"] == 0 and type(info.get("count")) is int
                and info["count"] == 0):
            rows = []
        if (not isinstance(rows, list) or info["total_count"] != len(rows)
                or info.get("count", len(rows)) != len(rows) or info.get("page", 1) != 1
                or info.get("total_pages", 1) not in (0, 1)):
            raise BudgetBlocked("Incomplete notification history.")
    if not isinstance(rows, list):
        raise BudgetBlocked(f"Unexpected Cloudflare {source} format.")
    if any(not isinstance(r, dict) or not isinstance(r.get("alert_type"), str)
           or not r["alert_type"] for r in rows):
        raise BudgetBlocked(f"Missing alert type in Cloudflare {source}.")
    return rows


def five_dollar_policy(row):
    if row["alert_type"] != BUDGET or row.get("enabled") is not True or not row.get("id"):
        return False
    amount = row.get("filters", {}).get("total_spend_dollars")
    emails = row.get("mechanisms", {}).get("email")
    return (isinstance(amount, list) and len(amount) == 1 and re.fullmatch(r"5(?:\.0+)?", str(amount[0]))
            and isinstance(emails, list) and any(isinstance(e, dict) and e.get("id") for e in emails))


def check_cloudflare(now):
    policies = notification_rows("policies")
    if not any(five_dollar_policy(row) for row in policies):
        raise BudgetBlocked("An enabled $5 email budget policy is required.")
    ids = {p["id"] for p in policies if p["alert_type"] == BUDGET and p.get("id")}
    since = (now - timedelta(days=HISTORY_DAYS)).strftime("%Y-%m-%dT%H:%M:%SZ")
    history = notification_rows(f"history?since={since}&page=1&per_page=1000")
    # Stop even on a higher threshold, a renamed policy or failed delivery.
    if any(r["alert_type"] in (BUDGET, "billing_usage_alert") or r.get("policy_id") in ids for r in history):
        raise BudgetBlocked("Cloudflare usage alert recorded. Review billing before rearming.")


def check_permit(now, *, monitor=False):
    token = os.environ.get("GH_TOKEN", "")
    base = f"/repos/{REPO}/actions/workflows/{WORKFLOW}"
    workflow = get_json("api.github.com", base, token)
    if (workflow.get("state") != "active" or workflow.get("path") != WORKFLOW_PATH
            or not workflow.get("id")):
        raise BudgetBlocked("Budget monitor disabled or missing.")
    # Never filter by success. A failed check breaks the chain permanently, even
    # when the alert rolls out of history. A manual arm starts a new chain.
    for attempt in range(3):
        runs = get_json("api.github.com", base + "/runs?branch=main&per_page=2", token)["workflow_runs"]
        if monitor or not runs or runs[0]["status"] == "completed" or attempt == 2:
            break
        # A poll may be finishing. Never substitute an older green run.
        time.sleep(4)
    if monitor:
        if (os.environ.get("GITHUB_RUN_ATTEMPT") != "1" or not runs
                or str(runs[0]["id"]) != os.environ["GITHUB_RUN_ID"]
                or runs[0]["run_attempt"] != 1 or runs[0]["workflow_id"] != workflow["id"]
                or runs[0]["head_branch"] != "main" or runs[0]["status"] != "in_progress"):
            raise BudgetBlocked("Expected a new monitor run on main.")
        action = os.environ.get("BUDGET_ACTION", "check")
        if (action == "arm" and os.environ.get("GITHUB_EVENT_NAME") == "workflow_dispatch"
                and runs[0]["event"] == "workflow_dispatch"):
            return
        if action != "check" or len(runs) < 2 or runs[1]["run_number"] + 1 != runs[0]["run_number"]:
            raise BudgetBlocked("Budget monitor stopped or missing a check.")
        run = runs[1]
    else:
        run = runs[0] if runs else {}
    if (run.get("status") != "completed" or run.get("conclusion") != "success"
            or run.get("event") not in ("schedule", "workflow_dispatch")
            or run.get("workflow_id") != workflow["id"] or run.get("head_branch") != "main"
            or run.get("run_attempt") != 1
            or not timedelta(0) <= now - datetime.fromisoformat(run["created_at"].replace("Z", "+00:00")) < PERMIT):
        raise BudgetBlocked("No fresh uninterrupted budget approval. Manual review required.")


def check(*, monitor=False):
    try:
        now = datetime.now(timezone.utc)
        check_permit(now, monitor=monitor)
        check_cloudflare(now)
    except BudgetBlocked:
        raise
    except Exception:
        raise BudgetBlocked("Could not validate budget controls.") from None


class BudgetGuard:
    """One guard per S3 client. Even SDK retries pass through this callback."""

    def __init__(self):
        self.until = 0
        self.blocked = False

    def __call__(self, **kwargs):
        if self.blocked:
            raise BudgetBlocked("Archive access suspended.")
        start = time.monotonic()
        if start >= self.until:
            self.blocked = True
            check()
            self.until = start + RECHECK_SECONDS
            if time.monotonic() >= self.until:
                raise BudgetBlocked("Budget check expired.")
            self.blocked = False


if __name__ == "__main__":
    try:
        check(monitor=True)
    except BudgetBlocked as err:
        raise SystemExit(f"::error::R2 paused. {err}") from None
    print("R2 budget check passed. Active $5 email policy and clear notification history.")

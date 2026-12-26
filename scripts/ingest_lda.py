#!/usr/bin/env python3
"""Download Lobbying Disclosure Act records from LDA.gov.

Three passes, all resumable:
  1. every LD-1/LD-2 whose specific-issue text matches an AI term
  2. every LD-1/LD-2 naming a tracked organization, AI or not, so that
     all-issue totals exist for quarters where AI was not mentioned
  3. LD-203 contribution reports for the tracked organizations
Set LDA_API_KEY to raise the anonymous limit of 15 requests per minute.
"""

from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = Path(os.environ.get("LDA_CACHE", ROOT / ".cache" / "lda"))
RAW_PATH = OUT_DIR / "filings.jsonl"
TRACKED_PATH = OUT_DIR / "tracked.jsonl"
LD203_PATH = OUT_DIR / "ld203.jsonl"
ENTITIES_PATH = ROOT / "data" / "entities.json"
STATE_PATH = OUT_DIR / "state.json"
LOG_PATH = OUT_DIR / "ingest.log"

QUERY = " OR ".join(
    [
        '"artificial intelligence"',
        '"machine learning"',
        '"generative AI"',
        '"large language model"',
        '"large language models"',
        '"foundation model"',
        '"foundation models"',
        "LLM",
        "LLMs",
        "AI",
    ]
)

PERIODS = [
    (2026, "third_quarter"),
    (2026, "second_quarter"),
    (2026, "first_quarter"),
    (2025, "fourth_quarter"),
    (2025, "third_quarter"),
    (2025, "second_quarter"),
    (2025, "first_quarter"),
]

BASE = "https://lda.gov/api/v1/filings/"
CONTRIBUTIONS = "https://lda.gov/api/v1/contributions/"
API_KEY = os.environ.get("LDA_API_KEY")
MIN_INTERVAL = 0.6 if API_KEY else 4.1
TRACKED_YEARS = [2026, 2025, 2024, 2023]
UA = "CongressTracker/0.1 (research snapshot; contact via project)"


def log(msg: str) -> None:
    line = f"{datetime.now(timezone.utc).isoformat()} {msg}"
    print(line, flush=True)
    with LOG_PATH.open("a", encoding="utf-8") as fh:
        fh.write(line + "\n")


def load_state() -> dict:
    if STATE_PATH.exists():
        return json.loads(STATE_PATH.read_text())
    return {"done": []}


def save_state(state: dict) -> None:
    STATE_PATH.write_text(json.dumps(state))


def fetch(url: str) -> dict:
    headers = {"Accept": "application/json", "User-Agent": UA}
    if API_KEY:
        headers["Authorization"] = f"Token {API_KEY}"
    req = urllib.request.Request(url, headers=headers)
    while True:
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                return json.load(resp)
        except urllib.error.HTTPError as err:
            if err.code == 429:
                retry = int(err.headers.get("Retry-After") or "60")
                log(f"throttled, sleeping {retry}s")
                time.sleep(retry + 1)
                continue
            if err.code >= 500:
                log(f"server {err.code}, sleeping 20s")
                time.sleep(20)
                continue
            raise
        except (urllib.error.URLError, TimeoutError) as err:
            log(f"network error {err}, sleeping 15s")
            time.sleep(15)


def compact(filing: dict) -> dict:
    client = filing.get("client") or {}
    registrant = filing.get("registrant") or {}
    activities = []
    for activity in filing.get("lobbying_activities") or []:
        activities.append(
            {
                "code": activity.get("general_issue_code"),
                "issue": activity.get("general_issue_code_display"),
                "description": activity.get("description") or "",
                "entities": [e.get("name") for e in (activity.get("government_entities") or []) if e.get("name")],
                "lobbyists": [
                    {
                        "id": person.get("id"),
                        "name": " ".join(
                            part
                            for part in (
                                person.get("first_name"),
                                person.get("middle_name"),
                                person.get("last_name"),
                                person.get("suffix_display"),
                            )
                            if part
                        ),
                        "covered": entry.get("covered_position"),
                        "new": bool(entry.get("new")),
                    }
                    for entry in activity.get("lobbyists") or []
                    for person in [entry.get("lobbyist") or {}]
                ],
            }
        )
    return {
        "filing_uuid": filing.get("filing_uuid"),
        "filing_type": filing.get("filing_type"),
        "filing_type_display": filing.get("filing_type_display"),
        "filing_year": filing.get("filing_year"),
        "filing_period": filing.get("filing_period"),
        "dt_posted": filing.get("dt_posted"),
        "income": filing.get("income"),
        "expenses": filing.get("expenses"),
        "document_url": filing.get("filing_document_url"),
        "client_id": client.get("id"),
        "self_filed": client.get("client_self_select"),
        "client_name": client.get("name"),
        "client_state": client.get("state"),
        "client_description": client.get("general_description") or client.get("description"),
        "registrant_id": registrant.get("id"),
        "registrant_name": registrant.get("name"),
        "activities": activities,
    }


def compact_contribution(row: dict) -> dict:
    registrant = row.get("registrant") or {}
    lobbyist = row.get("lobbyist") or {}
    return {
        "filing_uuid": row.get("filing_uuid"),
        "filing_type": row.get("filing_type"),
        "filing_year": row.get("filing_year"),
        "filing_period": row.get("filing_period"),
        "filer_type": row.get("filer_type"),
        "dt_posted": row.get("dt_posted"),
        "document_url": row.get("filing_document_url"),
        "registrant_id": registrant.get("id"),
        "registrant_name": registrant.get("name"),
        "lobbyist": " ".join(p for p in (lobbyist.get("first_name"), lobbyist.get("last_name")) if p) or None,
        "pacs": row.get("pacs") or [],
        "items": [
            {
                "type": item.get("contribution_type_display"),
                "contributor": item.get("contributor_name"),
                "payee": item.get("payee_name"),
                "honoree": item.get("honoree_name"),
                "amount": item.get("amount"),
                "date": item.get("date"),
            }
            for item in row.get("contribution_items") or []
        ],
    }


class Session:
    def __init__(self) -> None:
        self.state = load_state()
        self.done = set(self.state.get("done") or [])
        self.last = 0.0
        self.retrieved_at = datetime.now(timezone.utc).date().isoformat()

    def pull(self, key: str, base: str, params: dict[str, str], path: Path, shape) -> None:
        if key in self.done:
            return
        page, rows = 1, []
        while True:
            wait = MIN_INTERVAL - (time.time() - self.last)
            if wait > 0:
                time.sleep(wait)
            url = base + "?" + urllib.parse.urlencode({**params, "page": str(page), "page_size": "25"})
            self.last = time.time()
            data = fetch(url)
            rows.extend({**shape(item), "retrieved_at": self.retrieved_at} for item in data.get("results") or [])
            total = max(1, (int(data.get("count") or 0) + 24) // 25)
            if page % 10 == 0 or page >= total:
                log(f"{key} page {page}/{total}")
            if page >= total or not data.get("next"):
                break
            page += 1
        with path.open("a", encoding="utf-8") as handle:
            for row in rows:
                handle.write(json.dumps(row, ensure_ascii=False) + "\n")
        self.done.add(key)
        save_state({"done": sorted(self.done)})


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    session = Session()

    for year, period in PERIODS:
        session.pull(
            f"ai:{year}:{period}",
            BASE,
            {"filing_year": str(year), "filing_period": period, "filing_specific_lobbying_issues": QUERY},
            RAW_PATH,
            compact,
        )

    entities = json.loads(ENTITIES_PATH.read_text()) if ENTITIES_PATH.exists() else []
    for entity in entities:
        for term in entity.get("lda") or []:
            for year in TRACKED_YEARS:
                session.pull(
                    f"client:{term}:{year}",
                    BASE,
                    {"filing_year": str(year), "client_name": term},
                    TRACKED_PATH,
                    lambda row, slug=entity["slug"]: {**compact(row), "entity": slug},
                )
            if entity.get("ld203"):
                for year in (2026, 2025):
                    session.pull(
                        f"ld203:{term}:{year}",
                        CONTRIBUTIONS,
                        {"filing_year": str(year), "registrant_name": term},
                        LD203_PATH,
                        lambda row, slug=entity["slug"]: {**compact_contribution(row), "entity": slug},
                    )

    meta = {
        "retrieved_at": session.retrieved_at,
        "source": BASE,
        "query": QUERY,
        "periods": [f"{y}:{p}" for y, p in PERIODS],
        "tracked": [e["slug"] for e in entities],
    }
    (OUT_DIR / "meta.json").write_text(json.dumps(meta, indent=2))
    log("complete")


if __name__ == "__main__":
    main()

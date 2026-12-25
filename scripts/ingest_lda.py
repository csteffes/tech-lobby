#!/usr/bin/env python3
"""Download LDA filings whose specific-issue text matches tracked tech categories."""

from __future__ import annotations

import json
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

OUT_DIR = Path("/tmp/lda-ingest")
RAW_PATH = OUT_DIR / "filings.jsonl"
STATE_PATH = OUT_DIR / "state.json"
LOG_PATH = OUT_DIR / "ingest.log"

QUERY = " OR ".join(
    [
        '"artificial intelligence"',
        '"machine learning"',
        '"generative AI"',
        '"large language model"',
        "AI",
        "semiconductor",
        "semiconductors",
        "microelectronics",
        '"CHIPS Act"',
        '"CHIPS and Science"',
        '"data center"',
        '"data centers"',
        '"data centre"',
        '"cloud computing"',
        "cloud",
        "cybersecurity",
        '"cyber security"',
        "ransomware",
        "cyber",
        "telecommunications",
        "broadband",
        "5G",
        "cryptocurrency",
        "crypto",
        '"digital asset"',
        '"digital assets"',
        "stablecoin",
        '"virtual currency"',
        "bitcoin",
        "blockchain",
        '"autonomous vehicle"',
        '"autonomous vehicles"',
        '"self-driving"',
        '"self driving"',
        '"automated driving"',
        "robotaxi",
        "driverless",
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
MIN_INTERVAL = 4.4
UA = "CongressTracker/0.1 (research snapshot; contact via project)"


def log(msg: str) -> None:
    line = f"{datetime.now(timezone.utc).isoformat()} {msg}"
    print(line, flush=True)
    with LOG_PATH.open("a", encoding="utf-8") as fh:
        fh.write(line + "\n")


def load_state() -> dict:
    if STATE_PATH.exists():
        return json.loads(STATE_PATH.read_text())
    return {"done": [], "seen": []}


def save_state(state: dict) -> None:
    STATE_PATH.write_text(json.dumps(state))


def fetch(url: str) -> dict:
    req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": UA})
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
        "client_name": client.get("name"),
        "client_state": client.get("state"),
        "client_description": client.get("general_description") or client.get("description"),
        "registrant_id": registrant.get("id"),
        "registrant_name": registrant.get("name"),
        "activities": activities,
    }


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    state = load_state()
    seen = set(state.get("seen") or [])
    done = set(tuple(item) for item in state.get("done") or [])
    last = 0.0
    retrieved_at = datetime.now(timezone.utc).date().isoformat()

    for year, period in PERIODS:
        key = f"{year}:{period}"
        if key in done or (year, period) in done:
            log(f"skip {key}")
            continue
        page = 1
        total_pages = None
        while True:
            wait = MIN_INTERVAL - (time.time() - last)
            if wait > 0:
                time.sleep(wait)
            params = {
                "filing_year": str(year),
                "filing_period": period,
                "filing_specific_lobbying_issues": QUERY,
                "page": str(page),
                "page_size": "25",
            }
            url = BASE + "?" + urllib.parse.urlencode(params)
            last = time.time()
            data = fetch(url)
            count = int(data.get("count") or 0)
            total_pages = max(1, (count + 24) // 25)
            results = data.get("results") or []
            new = 0
            with RAW_PATH.open("a", encoding="utf-8") as fh:
                for filing in results:
                    uid = filing.get("filing_uuid")
                    if not uid or uid in seen:
                        continue
                    seen.add(uid)
                    row = compact(filing)
                    row["retrieved_at"] = retrieved_at
                    fh.write(json.dumps(row, ensure_ascii=False) + "\n")
                    new += 1
            state["seen"] = sorted(seen)
            save_state(state)
            log(f"{key} page {page}/{total_pages} got {len(results)} new {new} unique {len(seen)}")
            if page >= total_pages or not data.get("next"):
                break
            page += 1
        done.add(key)
        state["done"] = sorted(done)
        state["seen"] = sorted(seen)
        save_state(state)
        log(f"finished {key}")

    meta = {
        "retrieved_at": retrieved_at,
        "source": "https://lda.gov/api/v1/filings/",
        "query": QUERY,
        "unique_filings": len(seen),
        "periods": [f"{y}:{p}" for y, p in PERIODS],
    }
    (OUT_DIR / "meta.json").write_text(json.dumps(meta, indent=2))
    log(f"complete unique={len(seen)}")


if __name__ == "__main__":
    main()

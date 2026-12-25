#!/usr/bin/env python3
"""Classify downloaded LDA filings and write the Congress Tracker snapshot."""

from __future__ import annotations

import json
import re
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW_PATH = Path("/tmp/lda-ingest/filings.jsonl")
META_PATH = Path("/tmp/lda-ingest/meta.json")
STATE_PATH = Path("/tmp/lda-ingest/state.json")
OUT_PATH = ROOT / "data" / "snapshot.json"

PERIODS = [
    ("2025-q1", 2025, "first_quarter", "2025 Q1"),
    ("2025-q2", 2025, "second_quarter", "2025 Q2"),
    ("2025-q3", 2025, "third_quarter", "2025 Q3"),
    ("2025-q4", 2025, "fourth_quarter", "2025 Q4"),
    ("2026-q1", 2026, "first_quarter", "2026 Q1"),
    ("2026-q2", 2026, "second_quarter", "2026 Q2"),
    ("2026-q3", 2026, "third_quarter", "2026 Q3"),
]

CATEGORIES = [
    {
        "id": "ai",
        "name": "Artificial intelligence",
        "summary": "Filings that discuss artificial intelligence, machine learning, or generative models.",
        "patterns": [
            r"artificial intelligence",
            r"machine learning",
            r"generative ai",
            r"large language models?",
            r"foundation models?",
            r"\bllms?\b",
            r"\bai\b",
        ],
    },
    {
        "id": "semiconductors",
        "name": "Semiconductors",
        "summary": "Filings about chips, semiconductor manufacturing, and the CHIPS Act.",
        "patterns": [
            r"semiconductors?",
            r"microelectronics?",
            r"chips and science",
            r"chips act",
            r"chipmakers?",
            r"integrated circuits?",
            r"advanced chips?",
        ],
    },
    {
        "id": "cloud",
        "name": "Cloud and data centers",
        "summary": "Filings about cloud computing, hyperscale infrastructure, and data centers.",
        "patterns": [
            r"data centers?",
            r"data centres?",
            r"cloud computing",
            r"hyperscale",
            r"\bcloud\b",
        ],
    },
    {
        "id": "cybersecurity",
        "name": "Cybersecurity",
        "summary": "Filings about cybersecurity, ransomware, and cyber defense.",
        "patterns": [
            r"cybersecurity",
            r"cyber security",
            r"ransomware",
            r"cyberattacks?",
            r"cyber attacks?",
            r"\bcyber\b",
            r"\bcisa\b",
        ],
    },
    {
        "id": "telecom",
        "name": "Telecommunications",
        "summary": "Filings about broadband, spectrum, wireless networks, and telecom policy.",
        "patterns": [
            r"telecommunications?",
            r"broadband",
            r"\b5g\b",
            r"\b6g\b",
            r"net neutrality",
            r"radio spectrum",
            r"spectrum auction",
            r"spectrum license",
            r"wireless spectrum",
        ],
    },
    {
        "id": "crypto",
        "name": "Crypto and digital assets",
        "summary": "Filings about cryptocurrency, stablecoins, blockchain, and digital assets.",
        "patterns": [
            r"cryptocurrenc(?:y|ies)",
            r"\bcrypto\b",
            r"digital assets?",
            r"stablecoins?",
            r"virtual currency",
            r"\bbitcoin\b",
            r"blockchain",
        ],
    },
    {
        "id": "autonomous-vehicles",
        "name": "Autonomous vehicles",
        "summary": "Filings about self-driving cars, robotaxis, and automated driving.",
        "patterns": [
            r"autonomous vehicles?",
            r"self[- ]driving",
            r"automated driving",
            r"driverless",
            r"robotaxis?",
            r"autonomous trucks?",
        ],
    },
]

COMPILED = [
    (category["id"], [re.compile(pattern, re.I) for pattern in category["patterns"]])
    for category in CATEGORIES
]


def money(value: object) -> float | None:
    if value is None or value == "":
        return None
    return float(value)


def filing_text(filing: dict) -> str:
    parts = [filing.get("client_description") or ""]
    for activity in filing.get("activities") or []:
        parts.append(activity.get("issue") or "")
        parts.append(activity.get("description") or "")
    return "\n".join(parts)


def match_categories(text: str) -> list[str]:
    hits = []
    for category_id, patterns in COMPILED:
        if any(pattern.search(text) for pattern in patterns):
            hits.append(category_id)
    return hits


def excerpt_for(filing: dict, categories: list[str]) -> str:
    patterns = []
    for category_id, compiled in COMPILED:
        if category_id in categories:
            patterns.extend(compiled)
    descriptions = [
        (activity.get("description") or "").strip()
        for activity in filing.get("activities") or []
        if (activity.get("description") or "").strip()
    ]
    chosen = ""
    for description in descriptions:
        if any(pattern.search(description) for pattern in patterns):
            chosen = description
            break
    if not chosen and descriptions:
        chosen = descriptions[0]
    chosen = re.sub(r"\s+", " ", chosen).strip()
    if len(chosen) > 280:
        return chosen[:277].rstrip() + "..."
    return chosen


def period_id(year: int, period: str) -> str | None:
    for item_id, item_year, item_period, _label in PERIODS:
        if item_year == year and item_period == period:
            return item_id
    return None


def client_key(filing: dict) -> str:
    if filing.get("client_id") is not None:
        return f"id:{filing['client_id']}"
    return f"name:{(filing.get('client_name') or 'Unknown client').strip().upper()}"


def main() -> None:
    if not RAW_PATH.exists():
        raise SystemExit(f"missing raw filings at {RAW_PATH}")

    filings = []
    with RAW_PATH.open(encoding="utf-8") as handle:
        for line in handle:
            if line.strip():
                filings.append(json.loads(line))

    retrieved_at = None
    if META_PATH.exists():
        retrieved_at = json.loads(META_PATH.read_text()).get("retrieved_at")
    if not retrieved_at and filings:
        retrieved_at = filings[0].get("retrieved_at")

    completed_periods = None
    if STATE_PATH.exists() and not META_PATH.exists():
        completed_periods = set(json.loads(STATE_PATH.read_text()).get("done") or [])

    classified = []
    for filing in filings:
        pid = period_id(int(filing["filing_year"]), filing["filing_period"])
        if not pid:
            continue
        if completed_periods is not None:
            key = f"{filing['filing_year']}:{filing['filing_period']}"
            if key not in completed_periods:
                continue
        categories = match_categories(filing_text(filing))
        if not categories:
            continue
        income = money(filing.get("income"))
        expenses = money(filing.get("expenses"))
        if expenses is not None:
            amount = expenses
            amount_kind = "expenses"
        elif income is not None:
            amount = income
            amount_kind = "income"
        else:
            amount = None
            amount_kind = None
        classified.append(
            {
                **filing,
                "period_id": pid,
                "categories": categories,
                "amount": amount,
                "amount_kind": amount_kind,
                "excerpt": excerpt_for(filing, categories),
            }
        )

    latest: dict[tuple, dict] = {}
    for filing in classified:
        key = (
            filing.get("registrant_id"),
            filing.get("client_id"),
            filing.get("filing_year"),
            filing.get("filing_period"),
        )
        current = latest.get(key)
        if current is None or (filing.get("dt_posted") or "") >= (current.get("dt_posted") or ""):
            latest[key] = filing
    kept = list(latest.values())

    # Client-quarter spend: prefer a self-filed expense total, otherwise sum outside-firm income.
    client_quarters: dict[tuple, dict] = {}
    grouped: dict[tuple, list] = defaultdict(list)
    for filing in kept:
        grouped[(client_key(filing), filing["period_id"])].append(filing)

    for (ckey, pid), rows in grouped.items():
        expense_rows = [row for row in rows if row["amount_kind"] == "expenses" and row["amount"] is not None]
        income_rows = [row for row in rows if row["amount_kind"] == "income" and row["amount"] is not None]
        if expense_rows:
            amount = sum(row["amount"] for row in expense_rows)
            basis = "expenses"
        else:
            amount = sum(row["amount"] for row in income_rows)
            basis = "income"
        categories = sorted({category for row in rows for category in row["categories"]})
        client_quarters[(ckey, pid)] = {
            "client_key": ckey,
            "client_name": rows[0].get("client_name") or "Unknown client",
            "period_id": pid,
            "amount": amount,
            "basis": basis,
            "categories": categories,
            "filing_count": len(rows),
        }

    totals = []
    clients = []
    for category in CATEGORIES:
        for pid, _year, _period, _label in PERIODS:
            matching_clients = [
                row
                for row in client_quarters.values()
                if row["period_id"] == pid and category["id"] in row["categories"]
            ]
            matching_filings = [
                row for row in kept if row["period_id"] == pid and category["id"] in row["categories"]
            ]
            totals.append(
                {
                    "categoryId": category["id"],
                    "periodId": pid,
                    "amount": round(sum(row["amount"] for row in matching_clients), 2),
                    "clientCount": len(matching_clients),
                    "filingCount": len(matching_filings),
                }
            )
            for row in sorted(matching_clients, key=lambda item: item["amount"], reverse=True):
                clients.append(
                    {
                        "categoryId": category["id"],
                        "periodId": pid,
                        "clientName": row["client_name"],
                        "amount": round(row["amount"], 2),
                        "filingCount": row["filing_count"],
                        "basis": row["basis"],
                    }
                )

    snapshot_filings = []
    for filing in sorted(kept, key=lambda row: (row.get("dt_posted") or ""), reverse=True):
        snapshot_filings.append(
            {
                "uuid": filing["filing_uuid"],
                "clientName": filing.get("client_name") or "Unknown client",
                "registrantName": filing.get("registrant_name") or "Unknown registrant",
                "periodId": filing["period_id"],
                "posted": filing.get("dt_posted"),
                "amount": filing["amount"],
                "amountKind": filing["amount_kind"],
                "categories": filing["categories"],
                "excerpt": filing["excerpt"],
                "documentUrl": filing.get("document_url")
                or f"https://lda.gov/filings/public/filing/{filing['filing_uuid']}/print/",
                "issues": sorted(
                    {
                        activity.get("issue")
                        for activity in filing.get("activities") or []
                        if activity.get("issue")
                    }
                ),
            }
        )

    present_periods = [
        {"id": pid, "year": year, "period": period, "label": label}
        for pid, year, period, label in PERIODS
        if any(filing["period_id"] == pid for filing in kept)
    ]
    latest_period = present_periods[-1]["id"] if present_periods else PERIODS[-1][0]

    snapshot = {
        "retrievedAt": retrieved_at,
        "sourceName": "LDA.gov, U.S. Senate Office of Public Records",
        "sourceUrl": "https://lda.gov/",
        "citation": "Senate Office of Public Records cannot vouch for the data or analyses derived from these data after the data have been retrieved from LDA.gov.",
        "periods": present_periods,
        "latestPeriodId": latest_period,
        "categories": [
            {
                "id": category["id"],
                "name": category["name"],
                "summary": category["summary"],
            }
            for category in CATEGORIES
        ],
        "totals": totals,
        "clients": clients,
        "filings": snapshot_filings,
        "filingCount": len(snapshot_filings),
    }
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(snapshot, ensure_ascii=False))
    print(f"wrote {OUT_PATH} filings={len(snapshot_filings)} periods={len(present_periods)}")


if __name__ == "__main__":
    main()

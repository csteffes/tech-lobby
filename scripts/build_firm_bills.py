#!/usr/bin/env python3
"""Record 119th Congress AI bills named in outside-firm lobbying filings.

The site snapshot keeps only a short excerpt of each filing. Bill numbers often
sit later in the specific-issue text, so this reads the cached LDA filings and
writes the bill slugs found on each snapshot filing.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SNAPSHOT = ROOT / "data" / "snapshot.json"
BILLS = ROOT / "data" / "bills.json"
OUT = ROOT / "data" / "firm-filing-bills.json"
CACHES = [
    ROOT / ".cache" / "lda" / "filings.jsonl",
    ROOT / ".cache" / "lda" / "tracked.jsonl",
]

BILL_REF = re.compile(
    r"\b(H\.?\s?R\.?|S\.|H\.?\s?J\.?\s?Res\.?|S\.?\s?J\.?\s?Res\.?|H\.?\s?Res\.?|S\.?\s?Res\.?|H\.?\s?Con\.?\s?Res\.?|S\.?\s?Con\.?\s?Res\.?)\s?(\d{1,5})\b"
)
BILL_KIND = {
    "HR": "hr",
    "S": "s",
    "HJRES": "hjres",
    "SJRES": "sjres",
    "HRES": "hres",
    "SRES": "sres",
    "HCONRES": "hconres",
    "SCONRES": "sconres",
}


def bill_refs(text: str, known: set[str]) -> list[str]:
    found: list[str] = []
    for prefix, number in BILL_REF.findall(text or ""):
        kind = BILL_KIND.get(re.sub(r"[.\s]", "", prefix).upper())
        slug = f"{kind}{int(number)}"
        if kind and slug in known and slug not in found:
            found.append(slug)
    return found


def filing_text(row: dict) -> str:
    parts = []
    for activity in row.get("activities") or []:
        parts.append(activity.get("description") or "")
        parts.append(activity.get("issue") or "")
    return " ".join(parts)


def main() -> None:
    snapshot = json.loads(SNAPSHOT.read_text())
    known = {bill["slug"] for bill in json.loads(BILLS.read_text())["bills"]}
    wanted = {filing["uuid"] for filing in snapshot["filings"]}
    found: dict[str, list[str]] = {}

    for cache in CACHES:
        if not cache.exists():
            continue
        with cache.open() as handle:
            for line in handle:
                row = json.loads(line)
                uuid = row.get("filing_uuid")
                if uuid not in wanted or uuid in found:
                    continue
                refs = bill_refs(filing_text(row), known)
                if refs:
                    found[uuid] = refs

    for filing in snapshot["filings"]:
        uuid = filing["uuid"]
        if uuid in found:
            continue
        refs = bill_refs(filing.get("excerpt") or "", known)
        if refs:
            found[uuid] = refs

    OUT.write_text(json.dumps(found, indent=2, sort_keys=True) + "\n")
    print(f"wrote {len(found)} filings with bill references to {OUT}")


if __name__ == "__main__":
    main()

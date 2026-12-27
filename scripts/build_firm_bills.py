#!/usr/bin/env python3
"""Record approved AI bills named in in-house and outside-firm disclosures.

The site snapshot keeps only a short excerpt of each filing. Bill numbers often
sit later in the specific-issue text, so this reads the cached LDA filings and
writes the bill slugs found on each snapshot filing.
"""

from __future__ import annotations

import json
import os
from pathlib import Path

if __package__:
    from .bill_references import review_refs
else:
    from bill_references import review_refs

ROOT = Path(__file__).resolve().parents[1]
SNAPSHOT = ROOT / "data" / "snapshot.json"
BILLS = ROOT / "data" / "bills.json"
HELD = ROOT / "data" / "held-bill-references.json"
OUT = ROOT / "data" / "firm-filing-bills.json"
CACHES = [Path(os.environ.get("LDA_CACHE", ROOT / ".cache" / "lda")) / "filings.jsonl"]


def filing_text(row: dict) -> str:
    parts = []
    for activity in row.get("activities") or []:
        parts.append(activity.get("description") or "")
    return " ".join(parts)


def main() -> None:
    snapshot = json.loads(SNAPSHOT.read_text())
    known = {bill["slug"]: bill for bill in json.loads(BILLS.read_text())["bills"]}
    wanted = {filing["uuid"] for filing in snapshot["filings"]}
    saved = json.loads(OUT.read_text()) if OUT.exists() else {}
    held = json.loads(HELD.read_text()) if HELD.exists() else {}
    texts = {}
    for cache in CACHES:
        if not cache.exists():
            continue
        with cache.open() as handle:
            for line in handle:
                row = json.loads(line)
                uuid = row.get("filing_uuid")
                if uuid in wanted:
                    texts[uuid] = filing_text(row)

    if texts and set(texts) != wanted:
        raise ValueError("Partial LDA cache. Rebuild the reconciled snapshot first.")
    accepted, review = {}, {}
    for filing in snapshot["filings"]:
        uuid = filing["uuid"]
        prior = {}
        if uuid not in texts:
            # Never replace full-text identifiers with a partial excerpt.
            prior = dict.fromkeys(filing.get("bills", saved.get(uuid, [])))
            prior.update(held.get(uuid, {}))
        refs = review_refs(texts.get(uuid, filing.get("excerpt")), known, filing["posted"], filing["periodId"], prior)
        if any(not reason for reason in refs.values()):
            accepted[uuid] = [slug for slug, reason in refs.items() if not reason]
        if any(refs.values()):
            review[uuid] = {slug: reason for slug, reason in refs.items() if reason}

    for path, data in [(OUT, accepted), (HELD, review)]:
        path.write_text(json.dumps(data, indent=2, sort_keys=True) + "\n")
        print(f"wrote {len(data)} filings to {path}")


if __name__ == "__main__":
    main()

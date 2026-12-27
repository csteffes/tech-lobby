"""Link LD-2 citations to the entire federal catalog, separately from the public AI series."""
from __future__ import annotations

import json
from collections import defaultdict

if __package__:
    from .bill_references import review_refs
    from .build_firm_bills import CACHES, filing_text
    from .congress_sources import DATA, save
else:
    from bill_references import review_refs
    from build_firm_bills import CACHES, filing_text
    from congress_sources import DATA, save


def resolve(rows, filings, known):
    accepted, review, seen = defaultdict(list), {}, set()
    for row in rows:
        uuid = row["filing_uuid"]
        if uuid not in filings:
            continue
        if uuid in seen:
            raise ValueError(f"Duplicate effective filing {uuid}")
        seen.add(uuid)
        filing = filings[uuid]
        refs = review_refs(filing_text(row), known, filing["posted"], filing["periodId"])
        for slug, reason in refs.items():
            if reason:
                review.setdefault(uuid, {})[slug] = reason
            else:
                accepted[slug].append(uuid)
    if set(filings) != seen:
        raise ValueError("The LDA cache does not cover this snapshot. Reconcile the disclosure files first.")
    return dict(scanned=len(seen), citations={slug: sorted(accepted[slug]) for slug in sorted(accepted)}, held=review)


if __name__ == "__main__":
    catalog = json.loads((DATA / "bill-catalog.json").read_bytes())
    known = {b["slug"]: b for b in catalog["bills"]}
    public = json.loads((DATA / "bills.json").read_bytes())
    known.update({b["slug"]: b for b in public["bills"]})
    filings = {f["uuid"]: f for f in json.loads((DATA / "snapshot.json").read_bytes())["filings"]}
    with CACHES[0].open() as handle:
        result = resolve((json.loads(line) for line in handle), filings, known)
    save(DATA / "filing-measures.json", result)
    print(f"Matched {len(result['citations'])} congressional measures in {result['scanned']} LD-2s")

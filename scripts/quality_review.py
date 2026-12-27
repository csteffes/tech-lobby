"""Deterministic, bounded review samples. No inferred positions or estimates of population recall."""
from __future__ import annotations

import csv
from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path

from source_io import ROOT, digest, read, save


def sample(rows, period, stratum, size=100):
    def order(r):
        return digest((period + "/" + r["id"]).encode())
    buckets = defaultdict(list)
    for row in sorted(rows, key=order):
        buckets[stratum(row)].append(row)
    selected = []
    while len(selected) < size and buckets:
        for group in sorted(buckets):
            selected.append(buckets[group].pop())
            if not buckets[group]:
                del buckets[group]
            if len(selected) == size:
                break
    return selected


def build(old, new, as_of, root=ROOT):
    here = root / ".cache" / "refresh"
    here.mkdir(parents=True, exist_ok=True)
    prior = read(old / "snapshot.json")
    current = read(new / "snapshot.json")
    periods = [p["id"] for p in current["periods"]]
    def clients(snap):
        return {(p, c["slug"]): (round(x["amount"] * 100), x["basis"], x["filingCount"])
                for c in snap["companies"] for p, x in c["byPeriod"].items()}
    before, after = clients(prior), clients(current)
    changes = []
    for p, slug in sorted(before.keys() | after.keys()):
        a, b = before.get((p, slug)), after.get((p, slug))
        if a != b:
            changes.append(dict(period=p, slug=slug, before=a, after=b,
                                delta=(b[0] if b else 0) - (a[0] if a else 0)))
    changes.sort(key=lambda r: abs(r["delta"]), reverse=True)
    save(here / "changes.json", changes)
    context = read(root / ".cache/lda/coverage.json", {})
    included = [dict(id=r["uuid"], source=r["documentUrl"], rule=r.get("matchedPhrase") or "AI",
                     period=r["periodId"], material=(r["amount"] or 0) >= 1_000_000) for r in current["filings"]]
    archives = {p["id"]: p["archive"] for p in context.get("periods", [])}
    near = [dict(id=r["houseDocument"], period=r["periodId"], rule=r["term"],
                 source=archives[r["periodId"]], member=r["houseDocument"] + ".xml")
            for r in context.get("relatedCandidates", [])]
    window = periods[-1]
    selected = sample(included, window, lambda r: (r["period"], r["material"], r["rule"].lower()))
    rejected = sample(near, window, lambda r: (r["period"], r["rule"].lower()))
    with (here / "sample.csv").open("w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["queue", "period", "id", "rule", "source", "member", "reviewer", "decision", "reason", "minutes", "reviewed_at"])
        for label, items in (("included", selected), ("near miss", rejected)):
            for r in items:
                writer.writerow([label, r["period"], r["id"], r["rule"], r["source"], r.get("member", ""), "", "", "", "", ""])
    fr = read(new / "federal-register.json")
    end = (date.fromisoformat(as_of) + timedelta(days=14)).isoformat()
    closes = sorted({(d["commentsClose"], d["id"]) for d in fr
                     if d.get("commentsClose") and as_of <= d["commentsClose"] <= end})
    coverage = read(new / "fec-coverage.json")
    agencies = read(new / "public-records.json")
    lines = ["### Editorial review", "",
             f"{len(changes)} client-quarter revisions. Sampled {len(selected)} included and {len(rejected)} near misses.",
             f"{len(read(new / 'congress-review.json'))} bill candidates. {len(read(new / 'register-review.json'))} notice candidates.",
             f"{len(coverage['heldLinkedCommittees'])} linked committees on hold. {agencies['grants']['pending']} grants need review.",
             f"{len(read(new / 'evidence-rejected.json'))} research records withheld.", ""]
    for day, notice in closes:
        lines.append(f"- {day} deadline, [notice {notice}](https://www.federalregister.gov/d/{notice})")
    if changes:
        lines += ["", "Largest changes in all-issue dollars", ""]
        for r in changes[:10]:
            lines.append(f"- {r['period']} · {r['slug']} · {r['delta']/100:+,.2f}")
    (here / "digest.md").write_text("\n".join(lines) + "\n")
    return changes

"""Check House document continuity before advancing caches or replacing exports."""
from __future__ import annotations

from collections import defaultdict


# For a verified removal, record (series, previous revision, House document)
# and a nonempty source reference and reason. A revision is the published
# LD-1 checkedAt date or the prior LD-203 half-year archive SHA-256. Never
# waive a period or carry the exception into another release.
REVIEWED_REMOVALS: dict[tuple[str, str, str], str] = {}


def check_documents(series, revision, prior, current, minimum=0):
    observed = set(current)
    if len(observed) != len(current) or not all(observed):
        raise ValueError(f"{series} duplicate or empty House document ID")
    approved = {doc for (source, version, doc), reason in REVIEWED_REMOVALS.items()
                if source == series and version == revision and reason.strip() and doc not in observed}
    missing = set(prior) - observed - approved
    if missing:
        sample = ", ".join(sorted(missing)[:5])
        raise ValueError(f"{series} lost {len(missing)} earlier House documents, including {sample}")
    # Previously held LD-203 IDs are private. Their count still contributes
    # to the minimum even when a fresh runner has no earlier review queue.
    if len(observed) + len(approved) < minimum:
        raise ValueError(f"{series} matched version count fell below the prior release")


def check_registrations(previous, records):
    # LD-1 amendments and originals are separate published events.
    check_documents("LD-1", previous.get("checkedAt"),
                    [r["houseDocument"] for r in previous["records"]],
                    [r["houseDocument"] for r in records])


def check_contributions(previous, reports, held):
    def documents(rows):
        by_period = defaultdict(list)
        for row in rows:
            by_period[row["periodId"]].extend([row["houseDocument"], *row["replaces"]])
        return by_period

    prior = documents(previous["reports"])
    current = documents(reports)
    periods = {p["id"]: p for p in previous["periods"]}
    for pid in set(periods) | set(prior) | set(current) | set(held):
        if pid not in held:
            raise ValueError(f"LD-203 missing half-year {pid}")
        p = periods.get(pid, {})
        check_documents(f"LD-203 {pid}", p.get("sha256"), prior[pid],
                        current[pid] + held[pid], p.get("matchedVersions", 0))

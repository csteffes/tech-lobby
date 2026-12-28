"""Calendar, independent release checks and reproducible data manifests."""
from __future__ import annotations

import hashlib
import json
import math
import re
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

if __package__:
    from .source_io import digest, read, save
else:
    from source_io import digest, read, save

SCHEMA = 1
GROUPS = ("core", "profiles", "contributions", "money", "quotes", "records", "annual", "states", "comments", "election")


def shift(pid, n):
    if not re.fullmatch(r"\d{4}-q[1-4]", pid):
        raise ValueError("Invalid quarter")
    year, index = divmod(4 * int(pid[:4]) + int(pid[-1]) - 1 + n, 4)
    return f"{year}-q{index + 1}"


def due(pid, half=False):
    """Only January's third Monday can coincide with a regular LD-2 due date.
    The 30th for LD-203 never coincides with a recurring federal holiday.
    """
    start = shift(pid, 1)
    day = date(int(start[:4]), (int(start[-1]) - 1) * 3 + 1, 30 if half else 20)
    while day.weekday() >= 5 or (day.month == 1 and day.weekday() == 0 and 15 <= day.day <= 21):
        day += timedelta(days=1)
    return day


def plan(as_of, published):
    next_period = shift(published, 1)
    deadline = due(next_period)
    quarter = f"{as_of.year}-q{(as_of.month - 1)//3 + 1}"
    recent = shift(quarter, -1)
    half = f"{as_of.year - (as_of.month < 7)}-q{2 if as_of.month >= 7 else 4}"
    return dict(asOf=str(as_of), published=published, next=next_period, due=str(deadline),
                halfDue=str(due(half, True)), earliest=str(deadline + timedelta(days=7)),
                through=next_period if as_of > deadline else published,
                cycle=as_of.year + as_of.year % 2,
                intensive=-3 <= (as_of - due(recent)).days <= 2,
                rechecks=[shift(recent, n) for n in (-2, -1, 0) if (as_of - due(shift(recent, n))).days in (30, 90)])


def close_ready(p, checks, now, coverage):
    """Run twice, at least a day apart. A dry or offline replay is never a close check."""
    if p["through"] == p["published"]:
        return True
    candidate = p["through"]
    # An older missing archive does not invalidate a fresh, complete new quarter.
    latest = coverage["periods"][-1]
    if (coverage["throughPeriod"] != candidate or coverage["status"] != "reconciled"
            or latest.get("id", candidate) != candidate or latest.get("fallback")
            or latest.get("checkedAt", coverage["checkedAt"]) < p["asOf"]
            or coverage.get("apiWindow", {}).get("through", coverage["checkedAt"]) < p["asOf"]):
        return False
    entry = checks.setdefault(candidate, [])
    if not entry or (now - datetime.fromisoformat(entry[-1]["time"])).total_seconds() >= 86400:
        entry.append(dict(time=now.isoformat(), count=coverage["periods"][-1]["published"],
                          source=coverage["periods"][-1]["sha256"]))
    return len(entry) >= 2 and p["asOf"] >= p["earliest"]


def inventory(data):
    return {str(f.relative_to(data)): digest(f.read_bytes()) for f in sorted(data.rglob("*.json"))
            if f != data / "release.json"}


def identity(files):
    return digest(json.dumps(files, sort_keys=True).encode())[:20]


def parse(data, name):
    obj = read(data / (name + ".json"))
    if not obj:
        raise ValueError(f"{name} is absent or empty")
    return obj


def unique(rows, key):
    ids = [r[key] for r in rows]
    if not ids or not all(ids) or len(set(ids)) != len(ids):
        raise ValueError(f"Invalid or duplicate {key}")


def validate_core(data):
    snapshot = parse(data, "snapshot")
    cover = parse(data, "lda-coverage")
    bills = parse(data, "bills")
    unique(bills["bills"], "slug")
    unique(parse(data, "federal-register"), "id")
    unique(snapshot["filings"], "uuid")
    unique(snapshot["companies"], "slug")
    periods = [p["id"] for p in snapshot["periods"]]
    if (not periods or periods != [shift("2025-q1", n) for n in range(len(periods))]
            or periods[-1] != snapshot["latestPeriodId"] or any(p.get("provisional") for p in snapshot["periods"])):
        raise ValueError("Missing or provisional quarter")
    if (cover["status"] != "reconciled" or cover["unresolved"] or cover["throughPeriod"] != periods[-1] or
            cover["reports"] != snapshot["filingCount"] or snapshot["filingCount"] != len(snapshot["filings"])):
        raise ValueError("Inconsistent LDA coverage")
    companies = {r["slug"] for r in snapshot["companies"]}
    counts = dict.fromkeys(periods, 0)
    seen = set()
    for row in snapshot["filings"]:
        if row["companySlug"] not in companies or not row["documentUrl"] or not row["formType"]:
            raise ValueError("Filing missing source or identity")
        if not re.fullmatch(r"Q[1-4]|[1-4][AT@]", row["formType"]):
            raise ValueError("Registration in quarterly activity")
        if row["amount"] is not None and (not math.isfinite(row["amount"]) or row["amount"] < 0):
            raise ValueError("Unexpected filing amount")
        # House IDs identify the filer/client pair in the bulk series. The API's
        # per-registrant client ID is absent on archive-only records.
        key = (row["periodId"], row["houseId"])
        if key in seen or not all(key):
            raise ValueError(f"Unresolved disclosure series {key}")
        seen.add(key)
        counts[row["periodId"]] += 1
    if not all(counts.values()) or counts != {r["id"]: r["published"] for r in cover["periods"]}:
        raise ValueError("Quarter counts differ from archive audit")
    if (data / "lda-related.json").exists():
        related = read(data / "lda-related.json")
        unique(related, "houseDocument")
        documents = {f["houseDocument"] for f in snapshot["filings"]}
        archives = {r["id"]: r["archive"] for r in cover["periods"]}
        if len(related) != cover["related"] or any(
            r["houseDocument"] in documents or r["archive"] != archives[r["periodId"]]
            or r["term"] not in r["excerpt"] for r in related
        ):
            raise ValueError("Invalid or double-counted related House filings")
    return snapshot


def cents(value):
    return int((Decimal(str(value)) * 100).to_integral_exact())


def review_changes(old, new):
    """Do not silently accept changes in identity, attribution, or published leaders."""
    warnings = []
    # A complete inventory with a stable count can still lose a published
    # event or point a volume to a different proceeding. Compare against
    # the last approved selections, independent of ordering or new records.
    def links(row, field):
        return row[field] if field == "meeting" else set(row[field])

    for name, key, label, fields in (
        ("committee-meetings", "meetings", "committee events", ("bills", "committees")),
        ("printed-hearings", "volumes", "published hearings", ("meeting", "committees")),
    ):
        previous = read(old / f"{name}.json")
        if not previous:
            continue
        before = {row["id"]: row for row in previous[key]}
        after = {row["id"]: row for row in parse(new, name)[key]}
        removed = sorted(before.keys() - after.keys())
        if removed:
            warnings.append(f"Removed {label} ({len(removed)}) include {', '.join(removed[:5])}")
        for field in fields:
            changed = sorted(k for k in before.keys() & after.keys() if links(before[k], field) != links(after[k], field))
            if changed:
                warnings.append(f"{label.capitalize()} with revised {field} ({len(changed)}) include {', '.join(changed[:5])}")
    for name, key in (("bills", "bills"), ("fec", "orgGifts"), ("federal-register", None)):
        a, b = (parse(d, name) for d in (old, new))
        x, y = (a[key], b[key]) if key else (a, b)
        if len(x) and abs(len(y) - len(x)) > .2 * len(x):
            warnings.append(f"{name} count changed from {len(x)} to {len(y)}")
        if key == "orgGifts":
            before = {json.dumps(r, sort_keys=True) for r in x}
            additions = sum(json.dumps(r, sort_keys=True) not in before for r in y)
            if additions:
                warnings.append(f"{additions} new or revised organizational money records")
    snap, updated = (parse(d, "snapshot") for d in (old, new))
    known = {c["slug"] for c in snap["companies"]}
    added = [c["slug"] for c in updated["companies"] if c["slug"] not in known]
    if added:
        warnings.append(f"{len(added)} new client identities")
    def top(obj, q, tech):
        return sorted(((cents(c["byPeriod"][q]["amount"]), c["slug"]) for c in obj["companies"]
                       if q in c["byPeriod"] and (not tech or c["orgType"] in ("tech-company", "venture"))),
                      reverse=True)[:10]
    for period in updated["periods"]:
        q = period["id"]
        if any(top(snap, q, t) != top(updated, q, t) for t in (True, False)):
            warnings.append(f"{q} top ten changed")
        a = sum(f["periodId"] == q for f in snap["filings"])
        b = sum(f["periodId"] == q for f in updated["filings"])
        if a and abs(b - a) > a * .2:
            warnings.append(f"{q} disclosure count changed from {a} to {b}")
    a, b = (parse(d, "evidence") for d in (old, new))
    if a != b:
        warnings.append("Research records changed")
    return warnings


def manifest(data, states, *, published_at=None):
    snap = validate_core(data)
    previous = read(data / "release.json", {})
    files = inventory(data)
    current_id = identity(files)
    if previous.get("id") == current_id and previous.get("jobs") == states:
        return previous
    congress = parse(data, "congress-sources")
    quotes = parse(data, "quote-report")
    money = parse(data, "fec")
    unique(money["superPacs"], "committeeId")
    if not money.get("independentExpenditures"):
        raise ValueError("Missing campaign spending")
    cover = parse(data, "lda-coverage")
    rows = []
    def add(group, label, checked, count, unit):
        rows.append(dict(group=group, name=label, checked=checked, count=count, unit=unit))
    # A missing historical ZIP keeps its original verification date. Show the
    # live filing window separately, so readers can tell which one was refreshed.
    current_lda = min([p["checkedAt"] for p in cover["periods"] if not p.get("fallback")] +
                      [cover.get("apiWindow", {}).get("through", cover["checkedAt"])])
    add("lobbying", "Quarterly lobbying", current_lda, len(snap["filings"]), "effective reports")
    add("lobbying", "Related policy", current_lda, cover["related"], "reports outside rankings")
    add("lobbying", "Registrations", cover.get("registrationsCheckedAt", cover["checkedAt"]), cover["registrations"], "registration records")
    add("catalog", "Legislation", congress["status"]["checkedAt"], len(parse(data, "bills")["bills"]), "tracked measures")
    add("rules", "Federal Register", congress["register"]["checkedAt"], len(parse(data, "federal-register")), "documents")
    add("votes", "Roll calls", congress["status"].get("votesCheckedAt", congress["status"]["checkedAt"]),
        congress["status"]["votes"], "tracked votes")
    roster = congress["roster"]
    active = sum(bool(p["current"]) for p in parse(data, "legislators"))
    add("rosters", "Congressional rosters", roster["checkedAt"], active,
        f'current profiles · {roster["house"] + roster["senate"]} directory entries')
    state = read(data / "state-bills.json")
    if state:
        add("states", "LegiScan", state["checkedAt"], len(state["records"]),
            (f'selected bills in {len(state["jurisdictions"])} states' if state["mode"] == "pilot"
             else f'matches · {len(state["jurisdictions"])} jurisdictions screened'))
    meetings = parse(data, "committee-meetings")
    checked = meetings["indexed"] - meetings["pending"]
    add("hearings", "Committee meetings", meetings["checkedAt"], len(meetings["meetings"]),
        f'selected · {checked:,} of {meetings["indexed"]:,} events checked')
    publications = read(data / "printed-hearings.json")
    if publications:
        add("publications", "Published hearings", publications["checkedAt"], len(publications["volumes"]),
            f'selected · {publications["indexed"]:,} distinct volumes checked')
    fc = parse(data, "fec-coverage")
    add("money", f"Campaign finance · {money['cycle']}", fc["asOf"], len(money["superPacs"]), "tracked super PACs")
    prof = parse(data, "nonprofit-lobbying")
    add("profiles", "Nonprofit lobbying", prof["checkedAt"], len(prof["filings"]), "reports")
    election = parse(data, "nonprofit-election")
    add("election", "Nonprofit elections", election.get("reviewed"), len(election["pacs"]), "reviewed PACs")
    ld = read(data / "ld203.json")
    if ld:
        add("contributions", "Lobbyist contributions", ld["checkedAt"], len(ld["reports"]), "LD-203 reports")
    hits = [v for v in quotes["claims"].values() if v["status"] == "found"]
    add("quotes", "Quotation checks", min((v["verifiedAt"] for v in hits), default=None), len(hits), "verified passages")
    agency = parse(data, "public-records")
    tax = parse(data, "tax-returns")
    for k, title, unit in (("submissions", "AI Action Plan", "organization submissions"),
                           ("meetings", "Regulatory meetings", "meeting records")):
        add("records", title, agency[k]["source"]["checkedAt"], len(agency[k]["records"]), unit)
    comments = agency["comments"]
    add("comments", "Regulations.gov", comments["checkedAt"], len(comments["records"]),
        f'organization comments · {len(comments["coverage"])} pilot dockets')
    add("annual", "IRS public XML", tax["checkedAt"], len(tax["records"]), "returns")
    add("annual", "Gates Foundation", agency["grants"]["source"]["checkedAt"], len(agency["grants"]["records"]), "Code.org commitments")
    ca = agency["california"]
    add("annual", "California pilot", min(ca[k]["checkedAt"] for k in ("source", "bills", "billDelta")),
        len(ca["tables"]), "disclosure tables")
    for pac in money["superPacs"]:
        summary = fc["committees"][pac["committeeId"]]
        if not summary["reconciled"] or cents(summary["gap"]):
            raise ValueError("Unreconciled periodic allocation in headline committee set")
    if any(g.get("classification") not in ("contribution", "in-kind") for g in money["orgGifts"]):
        raise ValueError("Unverified organizational receipt")
    add("money", "FEC report reconciliation", fc["asOf"], len(fc["heldLinkedCommittees"]), "other committees held")
    add("money", "PAC discovery", parse(data, "fec-discovery")["asOf"], len(parse(data, "fec-discovery")["leads"]), "leads for review")
    add("legislation", "Bill text", parse(data, "bill-text-sources")["checkedAt"], len(parse(data, "congress-review")), "matches for review")
    gifts = parse(data, "nonprofit-gifts")
    review_day = date.fromisoformat(gifts["reviewedAt"])
    editorial = dict(reviewed=gifts["reviewedAt"], count=len(gifts["gifts"]),
                     due=str(review_day + timedelta(days=90)))
    panels = parse(data, "committee-witnesses")
    witness_review = dict(reviewed=panels["reviewedAt"], count=sum(len(p["witnesses"]) for p in panels["panels"]),
                          due=str(date.fromisoformat(panels["reviewedAt"]) + timedelta(days=90)))
    result = dict(schema=SCHEMA, editorial={"nonprofitGifts": editorial, "committeeWitnesses": witness_review},
                  id=current_id, previous=previous.get("id") if previous.get("id") != current_id else previous.get("previous"),
                  assembledAt=published_at or datetime.now(timezone.utc).isoformat(timespec="seconds"),
                  through=snap["latestPeriodId"], files=files, jobs=states, sources=rows,
                  heldQuotes=sum(v["status"] != "found" for v in quotes["claims"].values()),
                  unreachable=sum(bool(v.get("availability")) for v in hits))
    save(data / "release.json", result)
    return result


def verify(data):
    release = parse(data, "release")
    actual = inventory(data)
    if release["files"] != actual or release["id"] != identity(actual):
        raise ValueError("Release does not match the checked-in exports")
    validate_core(data)
    return release["id"]

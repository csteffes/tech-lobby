"""Independent cross-file reconciliation and age checks for the deployed release."""
from __future__ import annotations

import argparse
import json
import os
import re
from collections import Counter
from datetime import date, datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

if __package__:
    from .release import parse, plan, unique, verify
    from .hearing_links import validate_panels
else:
    from release import parse, plan, unique, verify
    from hearing_links import validate_panels

DAILY = {"core", "lobbying", "contributions", "rosters", "catalog", "votes", "legislation", "rules",
         "hearings", "publications", "money", "records", "comments"}
WEEKLY = {"ledger", "profiles", "quotes", "states", "election"}
MONTHLY = {"annual", "complete"}
EASTERN = ZoneInfo("America/New_York")


def freshness(release, now):
    """Check each job's last success independently of release assembly and the scheduler."""
    today = now.astimezone(EASTERN).date()
    utc = now.astimezone(timezone.utc).date()
    errors = []
    calendar = plan(today, release["through"])
    # A reconciled new quarter deliberately stays unpublished for a week.
    closing = calendar["through"] != release["through"] and str(today) <= calendar["earliest"]

    def check(label, stamp, maximum, day):
        try:
            age = (day - date.fromisoformat(stamp[:10])).days
        except (ValueError, TypeError):
            errors.append(f"{label} has no valid check date")
            return
        if age < 0 or age > maximum:
            errors.append(f"{label} last checked {stamp} (expected within {maximum} days)")

    for name in sorted(DAILY | WEEKLY | MONTHLY):
        job = release["jobs"].get(name, {})
        if job.get("status") != "checked":
            errors.append(f"{name} status is {job.get('status', 'missing')}")
        limit = 34 if name in MONTHLY else 8 if name in WEEKLY else 1
        check(name, job.get("success"), 9 if name == "lobbying" and closing else limit, today)

    monitored = set()
    for row in release["sources"]:
        group = row["group"]
        monitored.add(group)
        # Oldest verified quote can be thirty days old before its next weekly recheck.
        age = 37 if group == "quotes" else 34 if group == "annual" or row["name"] == "PAC discovery" else (
            8 if group in WEEKLY else 10 if group == "lobbying" and closing else 2)
        check(row["name"], row["checked"], age, utc)
    for group in sorted((DAILY | WEEKLY | MONTHLY) - {"core", "ledger", "complete"} - monitored):
        errors.append(f"{group} has no public coverage entry")
    if calendar["through"] != release["through"] and not closing:
        errors.append(f"{calendar['through']} is past the seven-day reconciliation window")
    return errors


def detail_keys(congress, prefix):
    return {k.removeprefix(prefix).replace("/", "-") for k in congress["sources"] if k.startswith(prefix)}


def hearing_coverage(congress, meetings, printed):
    events = detail_keys(congress, "meetings/")
    ids = [m["id"] for m in meetings["meetings"]]
    if (len(events) + meetings["pending"] != meetings["indexed"] or
            (meetings["coverage"] == "inventory" and meetings["pending"]) or
            len(ids) != len(set(ids)) or set(ids) - events):
        raise ValueError("Committee coverage differs from checked source IDs")
    volumes = detail_keys(congress, "volumes/")
    selected = [v["id"] for v in printed["volumes"]]
    incomplete = set(printed["incomplete"])
    if (len(volumes) != printed["indexed"] or len(selected) != len(set(selected)) or
            set(selected) & incomplete or (set(selected) | incomplete) - volumes):
        raise ValueError("Published hearings differ from checked source IDs")
    calendar = {m["id"]: m.get("date") for m in meetings["meetings"]}
    for item in printed["volumes"]:
        event = item.get("meeting")
        if event and (event not in calendar or calendar[event] not in item["dates"] or
                      event.rsplit("-", 1)[0] != item["id"].rsplit("-", 1)[0]):
            raise ValueError("Hearing link does not match the meeting calendar")


def reconcile(data):
    verify(data)
    release = parse(data, "release")
    congress = parse(data, "congress-sources")
    meeting = parse(data, "committee-meetings")
    printed = parse(data, "printed-hearings")
    hearing_coverage(congress, meeting, printed)
    panels = validate_panels(meeting["meetings"], parse(data, "committee-witnesses"))
    if sum(len(panel["witnesses"]) for panel in panels.values()) != release["editorial"]["committeeWitnesses"]["count"]:
        raise ValueError("Supplemental witness count differs from the release")
    status = congress["status"]
    catalog = parse(data, "bill-catalog")["bills"]
    bills = parse(data, "bills")["bills"]
    members = parse(data, "legislators")
    votes = parse(data, "votes")
    for records, field in ((catalog, "slug"), (members, "id"), (members, "slug"), (votes, "key")):
        unique(records, field)
    people = {p["id"] for p in members}
    tracked = {r["slug"] for r in bills}
    if (status["measures"] != len(catalog) or status["tracked"] != len(bills)
            or status["votes"] != len(votes) or tracked - {r["slug"] for r in catalog}
            or any(b.get("sponsor") and b["sponsor"] not in people for b in bills)):
        raise ValueError("Congress inventory or sponsorship mismatch")
    for v in votes:
        positions = Counter(v["members"].values())
        if (v["bill"] not in tracked or set(v["members"]) - people or
                v["yes"] != positions["Yea"] + positions["Aye"] or v["no"] != positions["Nay"] + positions["No"]):
            raise ValueError(f"Roll call does not reconcile: {v['key']}")
    lda = parse(data, "lda-coverage")
    registrations = parse(data, "lda-registrations")["records"]
    ld = parse(data, "ld203")
    unique(registrations, "houseDocument")
    unique(ld["reports"], "houseDocument")
    if (lda["registrations"] != len(registrations) or lda["related"] != len(parse(data, "lda-related")) or
            Counter(r["periodId"] for r in ld["reports"]) != {p["id"]: p["matchedReports"] for p in ld["periods"]}):
        raise ValueError("Disclosure coverage mismatch")
    state = parse(data, "state-bills")
    unique(state["records"], "id")
    if state["mode"] != "api" or len(set(state["jurisdictions"])) != 51:
        raise ValueError("Incomplete state inventory")
    comments = parse(data, "public-records")["comments"]
    if sum(comments["coverage"].values()) != comments["examined"] or len(comments["records"]) > comments["examined"]:
        raise ValueError("Regulations.gov inventory mismatch")
    counts = Counter(r["status"] for r in parse(data, "quote-report")["claims"].values())
    if sum(counts.values()) - counts["found"] != release["heldQuotes"]:
        raise ValueError("Quote hold count differs from the evidence")
    for source in congress["sources"].values():
        if not re.fullmatch(r"[0-9a-f]{64}", source["sha256"]) or source["bytes"] <= 0:
            raise ValueError("Invalid source digest or empty file")
    print(f"Reconciled {len(catalog):,} measures, {len(votes)} votes, {len(members)} member records, "
          f"{meeting['indexed'] - meeting['pending']:,} committee events and {printed['indexed']:,} volumes")
    return release


def reminders(release, today):
    notes = []
    review = release.get("editorial", {}).get("nonprofitGifts")
    if review and today >= date.fromisoformat(review["due"]):
        notes.append(f"Quarterly review due for nonprofit funding disclosures. Last reviewed {review['reviewed']}. "
                     "Check the source pages and amounts before updating reviewedAt.")
    witnesses = release.get("editorial", {}).get("committeeWitnesses")
    if witnesses and today >= date.fromisoformat(witnesses["due"]):
        notes.append(f"Review supplemental committee testimony, last reviewed {witnesses['reviewed']}. "
                     "Compare the programs and statements before updating reviewedAt.")
    return notes


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", type=Path, help="Check freshness on the live manifest only")
    parser.add_argument("--age", action="store_true", help="Check calendar freshness as well as local data")
    args = parser.parse_args()
    release = json.loads(args.live.read_bytes()) if args.live else reconcile(Path(__file__).resolve().parents[1] / "data")
    if args.live or args.age:
        now = datetime.now(timezone.utc)
        for note in reminders(release, now.astimezone(EASTERN).date()):
            print("::warning::" + note)
            if os.getenv("GITHUB_STEP_SUMMARY"):
                with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as out:
                    print("- " + note, file=out)
        errors = freshness(release, now)
        if errors:
            raise SystemExit("\n".join(errors))
        print(f"Within reporting windows for {len(release['jobs'])} jobs and {len(release['sources'])} source rows")


if __name__ == "__main__":
    main()

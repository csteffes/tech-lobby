"""Refresh the full GovInfo catalog, public selections, official votes, rosters and rules."""

from __future__ import annotations

import argparse
import hashlib
import html
import json
import re
import urllib.parse
import xml.etree.ElementTree as ET
from datetime import date, datetime

if __package__:
    from .congress_sources import DATA, EASTERN, Sources, active_congresses, archives, as_of, save, slug_for, start_year
    from .congress_rolls import chamber_rolls
    from .federal_register import collect_register
    from .committee_meetings import collect_meetings
    from .printed_hearings import collect_volumes
else:
    from congress_sources import DATA, EASTERN, Sources, active_congresses, archives, as_of, save, slug_for, start_year
    from congress_rolls import chamber_rolls
    from federal_register import collect_register
    from committee_meetings import collect_meetings
    from printed_hearings import collect_volumes

AI_TITLE = re.compile(
    r"artificial intelligence|(?<![A-Za-z.])A\.?I\.?(?![A-Za-z])|machine learning|deep ?fake|\bgenerative (?:AI|artificial intelligence|models?)\b|large language model|foundation model|"
    r"frontier model|chatbot|algorithmic|automated decision|data center|chip security|OVERWATCH|GAIN AI|FRONTIER Act|digital replica|NO FAKES|remote access security",
    re.I,
)
AI_BODY = re.compile(r"artificial intelligence|machine learning|generative AI|chatbot|deepfake", re.I)
# Manually verified operative provisions, outside the comparable title series.
PROVISIONS = {
    "s6088": ("AI strategy and chip export controls", "https://www.govinfo.gov/content/pkg/BILLS-119s6088enr/html/BILLS-119s6088enr.htm"),
    "hr8994": ("Section 3 addresses collective licensing for generative AI", "https://www.govinfo.gov/content/pkg/BILLS-119hr8994ih/html/BILLS-119hr8994ih.htm"),
}
# Large vehicles that carried AI provisions; kept for the provision histories.
VEHICLES = {"hr1", "s1071", "hr3838", "s2296", "hr8800", "s4784", "hr11244"}

SITE = {
    "hr": "house-bill", "s": "senate-bill", "hjres": "house-joint-resolution", "sjres": "senate-joint-resolution",
    "hconres": "house-concurrent-resolution", "sconres": "senate-concurrent-resolution", "hres": "house-resolution", "sres": "senate-resolution",
}
LABEL = {"hr": "H.R.", "s": "S.", "hjres": "H.J.Res.", "sjres": "S.J.Res.", "hconres": "H.Con.Res.", "sconres": "S.Con.Res.", "hres": "H.Res.", "sres": "S.Res."}


def plain(value: str | None) -> str:
    text = re.sub(r"<[^>]+>", " ", value or "")
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def stage(actions: list[dict], laws: bool, origin: str) -> str:
    text = " | ".join(a["text"] for a in actions)
    if laws or "Became Public Law" in text:
        return "law"
    if "Vetoed by President" in text:
        return "vetoed"
    if "Presented to President" in text:
        return "to-president"
    house = bool(re.search(r"Passed/agreed to in House|On passage Passed|On motion to suspend the rules and pass.*Agreed", text))
    senate = bool(re.search(r"Passed/agreed to in Senate|Passed Senate", text))
    if house and senate:
        return "passed-both"
    if house:
        return "passed-house"
    if senate:
        return "passed-senate"
    if re.search(r"Ordered to be Reported|Reported by|Placed on|Reported \(|ordered to be reported", text, re.I):
        return "reported"
    return "introduced"


def vote_date(raw):
    if raw and "T" in raw:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo:
            return dt.astimezone(EASTERN).date().isoformat()
    return (raw or "")[:10]


def parse_bill(root: ET.Element, kind: str, catalog=None) -> dict | None:
    bill = root.find("bill")
    if bill is None:
        return None
    number = bill.findtext("number") or ""
    congress = int(bill.findtext("congress"))
    slug = slug_for(congress, f"{kind}{number}")
    label = f"{LABEL[kind]} {number}"
    bill_url = f"https://www.congress.gov/bill/{congress}th-congress/{SITE[kind]}/{number}"
    titles = [t.findtext("title") or "" for t in bill.findall("titles/item")]
    official = bill.findtext("title") or ""
    summaries = [s for s in bill.findall("summaries/summary")]
    summary = plain(summaries[-1].findtext("text") or summaries[-1].findtext("cdata/text")) if summaries else ""
    subjects = [e.text or "" for e in bill.findall(".//legislativeSubjects/item/name")]
    named = next((m for t in [official, *titles] if (m := AI_TITLE.search(t))), None)
    if catalog is not None:
        catalog.append(dict(slug=slug, congress=congress, type=kind, number=number, label=label, title=official,
                            introduced=bill.findtext("introducedDate"), url=bill_url,
                            updated=bill.findtext("updateDateIncludingText") or bill.findtext("updateDate"),
                            hasText=bool(bill.findall("textVersions/item")), summaryHit=bool(AI_BODY.search(summary)),
                            stage=plain(bill.findtext("latestAction/text"))[:200]))
    if slug not in VEHICLES and not named and slug not in PROVISIONS:
        return None

    actions = []
    votes = []
    seen = set()
    for item in bill.findall("actions/item"):
        text = plain(item.findtext("text"))
        date = item.findtext("actionDate")
        for vote in item.findall("recordedVotes/recordedVote"):
            url = vote.findtext("url")
            if url and url not in {v["url"] for v in votes}:
                votes.append({"url": url, "chamber": vote.findtext("chamber"), "roll": vote.findtext("rollNumber"), "date": vote_date(vote.findtext("date")), "question": text[:300]})
        if (date, text) in seen:
            continue
        seen.add((date, text))
        event = hashlib.sha256(f"{slug}/{date}/{text}".encode()).hexdigest()[:16]
        actions.append({"date": date, "text": text, "id": event, "code": item.findtext("actionCode")})

    amendments = []
    for item in bill.findall("amendments/amendment"):
        purpose = plain(item.findtext("purpose") or item.findtext("description"))
        amendment_votes = [
            {"url": v.findtext("url"), "chamber": v.findtext("chamber"), "roll": v.findtext("rollNumber"), "date": vote_date(v.findtext("date"))}
            for v in item.findall(".//recordedVotes/recordedVote")
        ]
        if slug in VEHICLES and not re.search(r"artificial intelligence|(?<![A-Za-z.])AI(?![A-Za-z])|moratorium", purpose):
            continue
        sponsor = item.find("sponsors/item")
        amendments.append(
            {
                "number": f"{item.findtext('type')} {item.findtext('number')}",
                "purpose": purpose[:500],
                "sponsor": sponsor.findtext("bioguideId") if sponsor is not None else None,
                "sponsorName": sponsor.findtext("fullName") if sponsor is not None else None,
                "submitted": (item.findtext("submittedDate") or "")[:10],
                "latest": plain(item.findtext("latestAction/text"))[:300],
                "latestDate": item.findtext("latestAction/actionDate"),
                "votes": list({v["url"]:v for v in amendment_votes if v["url"]}.values()),
            }
        )

    sponsor = bill.find("sponsors/item")
    short = [
        t.findtext("title")
        for t in bill.findall("titles/item")
        if "Short Title" in (t.findtext("titleType") or "") and "portion" not in (t.findtext("titleType") or "").lower()
    ]
    display = next((t for t in short if t), None) or official
    # Congress.gov's principal title for the enacted S. 146 is the familiar short name.
    if slug == "s146":
        display = official
    return {
        "slug": slug,
        "type": kind,
        "number": number,
        "label": label,
        "congress": congress,
        "scope": "context" if slug in VEHICLES else "provision" if slug in PROVISIONS else "core",
        "provisionUrl": PROVISIONS[slug][1] if slug in PROVISIONS else None,
        "title": display,
        "officialTitle": official,
        "aliases": sorted(set(titles) - {"", display, official}),
        "inclusionReason": ("Large bill tracked for AI provisions" if slug in VEHICLES else
                            PROVISIONS[slug][0] if slug in PROVISIONS else f"Title mentions “{named.group().strip()}”"),
        "introduced": bill.findtext("introducedDate"),
        "sponsor": sponsor.findtext("bioguideId") if sponsor is not None else None,
        "sponsorName": sponsor.findtext("fullName") if sponsor is not None else None,
        "cosponsors": [
            {"id": c.findtext("bioguideId"), "date": c.findtext("sponsorshipDate"), "original": c.findtext("isOriginalCosponsor") == "True"}
            for c in bill.findall("cosponsors/item")
            if not c.findtext("sponsorshipWithdrawnDate")
        ],
        "committees": sorted({c.findtext("name") or "" for c in bill.findall("committees/item")} - {""}),
        "policyArea": bill.findtext("policyArea/name"),
        "subjects": subjects[:25],
        "summary": summary if len(summary) <= 2400 else summary[:2400].rsplit(". ", 1)[0] + ".",
        "summaryExcerpt": len(summary) > 2400,
        "actions": sorted(actions, key=lambda a: a["date"] or "", reverse=True),
        "votes": votes,
        "amendments": amendments,
        "versions": sorted(
            [
                {
                    "type": v.findtext("type"),
                    "date": (v.findtext("date") or "")[:10] or None,
                    "url": next((f.findtext("url") for f in v.findall("formats/item") if f.findtext("url")), None),
                }
                for v in bill.findall("textVersions/item")
            ],
            key=lambda v: v["date"] or "",
        ),
        "related": [
            {"slug": slug_for(congress, f"{(r.findtext('type') or '').lower()}{r.findtext('number')}"), "title": r.findtext("title"), "relation": r.findtext("relationshipDetails/item/type")}
            for r in bill.findall("relatedBills/item")
            if r.findtext("congress") == str(congress)
        ],
        "stage": stage(actions, bill.find("laws/item") is not None, bill.findtext("originChamber") or ""),
        "latestAction": {"date": bill.findtext("latestAction/actionDate"), "text": plain(bill.findtext("latestAction/text"))},
        "url": bill_url,
        "vehicle": slug in VEHICLES,
    }


def vote_record(src, url: str) -> dict:
    target = urllib.parse.urlsplit(url)
    if target.scheme != "https" or target.hostname not in {"clerk.house.gov", "www.senate.gov"}:
        raise ValueError(f"Unrecognized roll-call source {url}")
    name = "/".join(target.path.split("/")[-2:])
    root = ET.fromstring(src.read(f"votes/{name}", url, "xml"))
    if "clerk.house.gov" in url:
        meta = root.find("vote-metadata")
        members = {
            v.find("legislator").get("name-id"): v.findtext("vote")
            for v in root.findall(".//recorded-vote")
            if v.find("legislator") is not None
        }
        return {
            "question": plain(meta.findtext("vote-question")),
            "subject": plain(meta.findtext("vote-desc")) or plain(meta.findtext("legis-num")),
            "result": plain(meta.findtext("vote-result")),
            "yes": int(meta.findtext("vote-totals/totals-by-vote/yea-total") or 0),
            "no": int(meta.findtext("vote-totals/totals-by-vote/nay-total") or 0),
            "members": members,
            "idType": "bioguide",
        }
    return {
        "question": plain(root.findtext("question")),
        "subject": plain(root.findtext("vote_title")) or plain(root.findtext("vote_document_text")),
        "result": plain(root.findtext("vote_result")),
        "yes": int(root.findtext("count/yeas") or 0),
        "no": int(root.findtext("count/nays") or 0),
        "members": {m.findtext("lis_member_id"): m.findtext("vote_cast") for m in root.findall("members/member")},
        "idType": "lis",
    }


def chamber_since(terms: list[dict]) -> str:
    """Start of this spell in the current chamber. Allow for adjournment between terms."""
    first = terms[-1]
    for previous in reversed(terms[:-1]):
        gap = date.fromisoformat(first["start"]) - date.fromisoformat(previous["end"])
        if previous["type"] != first["type"] or gap.days > 31:
            break
        first = previous
    return first["start"][:4]


def roster(src, congresses):
    people_url = "https://unitedstates.github.io/congress-legislators/"
    current, historical, committees, membership = [src.json("roster/"+key, people_url+key+".json") for key in
        ("legislators-current", "legislators-historical", "committees-current", "committee-membership-current")]
    house = ET.fromstring(src.read("roster/house", "https://clerk.house.gov/xml/lists/MemberData.xml", "xml"))
    senate = ET.fromstring(src.read("roster/senate-assignments", "https://www.senate.gov/legislative/LIS_MEMBER/cvc_member_data.xml", "xml"))
    house_members = {m.findtext("member-info/bioguideID"): m for m in house.findall("members/member")
                     if m.findtext("member-info/bioguideID")}
    senate_members = {m.findtext("bioguideId"): m for m in senate.findall("senator") if m.findtext("bioguideId")}
    if not (380 <= len(house_members) <= 441 and 90 <= len(senate_members) <= 100):
        raise ValueError("Unusable chamber rosters")
    official = set(house_members) | set(senate_members)
    latest = {p["id"]["bioguide"] for p in current}
    mismatches = sorted(official ^ latest)
    if len(mismatches) > 10:
        raise ValueError("Roster transition incomplete. Keep the previous release.")
    if int(house.findtext("title-info/congress-num")) != congresses[-1]:
        raise ValueError("House directory has not yet switched to the new Congress")
    previous = {p["id"]: p for p in json.loads((DATA / "legislators.json").read_bytes())} if (DATA / "legislators.json").exists() else {}
    occupied = {p["slug"] for p in previous.values()}
    issues = []
    recent = [p for p in historical if p["terms"][-1]["end"] >= "2025-01-03"]

    by_committee: dict[str, list] = {}
    for committee in committees:
        for member in membership.get(committee["thomas_id"], []):
            by_committee.setdefault(member["bioguide"], []).append({"name": committee["name"], "title": member.get("title"), "url": committee.get("url")})

    legislators = []
    for person in [*current, *recent]:
        term = person["terms"][-1]
        ids = person["id"]
        name = person["name"].get("official_full") or f"{person['name']['first']} {person['name']['last']}"
        code = ids["bioguide"]
        if code in senate_members and senate_members[code].get("lis_member_id") != ids.get("lis"):
            raise ValueError(f"Senate LIS crosswalk conflict for {code}")
        if code in house_members and house_members[code].find("member-info/state").get("postal-code") != term["state"]:
            issues.append({"id":code, "reason":"state mismatch"})
        if code in senate_members and senate_members[code].findtext("state") != term["state"]:
            issues.append({"id":code, "reason":"state mismatch"})
        for fec_id in ids.get("fec") or []:
            if not re.fullmatch(r"[HSP][A-Z0-9]{8}", fec_id):
                issues.append({"id":code,"reason":"unrecognized FEC candidate ID"})
        legislators.append(
            {
                "id": ids["bioguide"],
                "slug": re.sub(r"[^a-z0-9]+", "-", name.lower().replace("á", "a").replace("é", "e").replace("í", "i").replace("ñ", "n")).strip("-"),
                "name": name,
                "last": person["name"]["last"],
                "lis": ids.get("lis"),
                "fec": ids.get("fec") or [],
                "party": term.get("party"),
                "state": term["state"],
                "district": term.get("district"),
                "chamber": "Senate" if term["type"] == "sen" else "House",
                "since": chamber_since(person["terms"]),
                "termEnd": term["end"],
                "current": code in latest and code in official,
                "terms": [{k: t.get(k) for k in ("type", "start", "end", "state", "district", "party")}
                          for t in person["terms"] if t["end"] >= "2025-01-03"],
                "committees": by_committee.get(ids["bioguide"], []),
                "url": f"https://www.congress.gov/member/{ids['bioguide']}",
            }
        )
        item = legislators[-1]
        if code in previous:
            item["slug"] = previous[code]["slug"]
        elif item["slug"] in occupied:
            item["slug"] += "-" + code.lower()
        occupied.add(item["slug"])
        if code in house_members:
            item["committeeCodes"] = [c.get("comcode") for c in house_members[code].findall("committee-assignments/committee")]
        elif code in senate_members:
            item["committeeCodes"] = [c.get("code") for c in senate_members[code].findall("committees/committee")]
        else:
            item["committeeCodes"] = []
    if len({m["id"] for m in legislators}) != len(legislators) or len({m["slug"] for m in legislators}) != len(legislators):
        raise ValueError("Duplicate Bioguide ID or profile URL")
    if set(previous) - {m["id"] for m in legislators}:
        raise ValueError("A historical profile disappeared")
    return legislators, dict(checkedAt=src.checked("roster/"), mismatches=mismatches, issues=issues,
                             housePublished=house.get("publish-date"), senatePublished=senate.findtext("lastUpdate/date"),
                             house=len(house_members), senate=len(senate_members))


def collect_bills(src, congresses):
    bills, catalog = [], []
    for congress, _, kind, archive in archives(src, congresses, "BILLSTATUS"):
        for name in archive.namelist():
            root = ET.fromstring(archive.read(name))
            if (root.findtext("bill/congress") != str(congress) or (root.findtext("bill/type") or "").lower() != kind
                    or not (root.findtext("bill/number") or "").isdigit()):
                raise ValueError(f"Unexpected GovInfo record {name}")
            if (root.findtext("bill/introducedDate") or "") > str(as_of()):
                continue
            parsed = parse_bill(root, kind, catalog)
            if parsed:
                if (parsed["latestAction"]["date"] or "") > str(as_of()):
                    raise ValueError("Use an archived source snapshot for a past INPUT_AS_OF")
                bills.append(parsed)
    if len({r["slug"] for r in catalog}) != len(catalog):
        raise ValueError("Duplicate status records")
    if not set(PROVISIONS).issubset({b["slug"] for b in bills}):
        raise ValueError("Missing reviewed AI provisions")
    previous = DATA / "bill-catalog.json"
    if previous.exists():
        missing = {b["slug"] for b in json.loads(previous.read_bytes())["bills"]} - {r["slug"] for r in catalog}
        if missing:
            raise ValueError(f"Missing previously collected measures {sorted(missing)[:5]}")
    bills.sort(key=lambda b: (b["latestAction"]["date"] or "", b["slug"]), reverse=True)
    return bills, sorted(catalog, key=lambda b: b["slug"])


def selected_votes(src, bills, legislators, indexes):
    lis = {p["lis"]: p["id"] for p in legislators if p["lis"]}
    people = {p["id"] for p in legislators}
    indexed = {v["url"]:v for v in indexes}
    votes = {}
    for bill in bills:
        if bill["sponsor"] and bill["sponsor"] not in people:
            raise ValueError(f"Unknown sponsor {bill['slug']}")
        # A vote on the full budget/defense vehicle is not a specific vote on AI.
        listed = [(v, None) for v in bill["votes"]] if not bill["vehicle"] else []
        if not bill["vehicle"]:
            for row in indexes:
                if row["bill"] == bill["slug"] and row["url"] not in {v["url"] for v in bill["votes"]}:
                    listed.append((row, None))
        listed += [(v, a) for a in bill["amendments"] for v in a["votes"]]
        for vote, amendment in listed:
            if vote["url"] not in indexed:
                raise ValueError(f"Missing official chamber index record {vote['url']}")
            if any(str(vote[k]) != indexed[vote["url"]][k] for k in ("chamber", "roll", "date")):
                raise ValueError(f"Chamber record and BILLSTATUS disagree {vote['url']}")
            record = vote_record(src, vote["url"])
            members = {(lis.get(k) if record["idType"] == "lis" else k): v for k, v in record["members"].items()}
            if not members or set(members) - people or len(members) != len(record["members"]):
                raise ValueError(f"Unresolved roll call member for {vote['url']}")
            if (sum(v in ("Yea", "Aye") for v in members.values()) != record["yes"] or
                    sum(v in ("Nay", "No") for v in members.values()) != record["no"]):
                raise ValueError(f"Vote totals differ from member positions {vote['url']}")
            congress = bill["congress"]
            session = int(vote["date"][:4]) - start_year(congress) + 1
            key = f"{congress}-{session}-{vote['chamber'].lower()}-{vote['roll']}"
            kind = ("amendment" if amendment else "passage" if re.search(r"\bpass(age)?\b", record["question"], re.I)
                    else "procedure")
            legacy_id = f"{vote['chamber'].lower()}-{vote['date'][:4]}-{vote['roll']}"
            votes[key] = dict(id=legacy_id if congress == 119 else key, key=key, congress=congress, session=session,
                              kind=kind, bill=bill["slug"], amendment=amendment["number"] if amendment else None,
                              purpose=amendment["purpose"] if amendment else None, chamber=vote["chamber"],
                              roll=vote["roll"], date=vote["date"], question=record["question"], subject=record["subject"],
                              result=record["result"], yes=record["yes"], no=record["no"], url=vote["url"], members=members)
    return list(votes.values())


# Each stage owns its export files and a disjoint part of the source manifest.
# A failed stage can therefore retain *both* the old data and its source checks.
STAGES = {
    "rosters": (("legislators.json",), ("roster/",)),
    "catalog": (("bill-catalog.json", "bills.json"), ("BILLSTATUS/",)),
    "votes": (("votes.json",), ("rolls/", "votes/")),
    "rules": (("federal-register.json", "register-review.json"), ("register/",)),
    "hearings": (("committee-meetings.json",), ("meetings/", "meeting-list/")),
    "publications": (("printed-hearings.json",), ("volumes/", "volume-list/")),
}


def build(src, only=None):
    congresses = active_congresses()
    selected = [only] if only else list(STAGES)
    outputs = {}

    def current(name):
        return outputs[name] if name in outputs else json.loads((DATA / f"{name}.json").read_bytes())

    manifest = current("congress-sources") if only else {"status": {}, "sources": {}}
    status = manifest["status"]
    if "rosters" in selected:
        outputs["legislators"], manifest["roster"] = roster(src, congresses)
    if "catalog" in selected:
        bills, catalog = collect_bills(src, congresses)
        people = {p["id"] for p in current("legislators")}
        for bill in bills:
            if bill["sponsor"] and bill["sponsor"] not in people:
                raise ValueError(f"Unknown sponsor {bill['slug']}")
        # Old roll calls, bill text and filing citations must remain usable if
        # any downstream source is unavailable during this run.
        if (DATA / "bills.json").exists():
            missing = {b["slug"] for b in current("bills")["bills"]} - {b["slug"] for b in bills}
            if missing:
                raise ValueError(f"Tracked measures disappeared: {sorted(missing)[:5]}")
        stamp = src.checked("BILLSTATUS/")
        if "checkedAt" in status:
            # Older releases used a single check date for bills and rolls.
            status.setdefault("votesCheckedAt", status["checkedAt"])
        status.update(checkedAt=stamp, congresses=congresses, measures=len(catalog), tracked=len(bills),
                      pendingText=sum(not b["hasText"] for b in catalog))
        outputs["bill-catalog"] = dict(retrievedAt=stamp, congresses=congresses, bills=catalog)
        outputs["bills"] = dict(retrievedAt=stamp, congress=congresses[-1], congresses=congresses, bills=bills)
    if "votes" in selected:
        indexes = chamber_rolls(src, congresses)
        votes = selected_votes(src, current("bills")["bills"], current("legislators"), indexes)
        if not any(v["bill"] == "s6088" and v["id"] == "house-2026-382" and (v["yes"], v["no"]) == (331, 0) for v in votes):
            raise ValueError("Missing or revised S. 6088 roll")
        status.update(votes=len(votes), indexedVotes=len(indexes), votesCheckedAt=src.checked("votes/"))
        outputs["votes"] = votes
    if "rules" in selected:
        outputs["federal-register"], outputs["register-review"], manifest["register"] = collect_register(src)
    if "hearings" in selected:
        replay = current("congress-sources")["sources"] if src.offline and (DATA / "congress-sources.json").exists() else None
        meetings = collect_meetings(src, congresses, {b["slug"] for b in current("bills")["bills"]}, replay=replay)
        if (DATA / "committee-meetings.json").exists():
            prior = current("committee-meetings")
            if prior["coverage"] != "pilot" and meetings["coverage"] == "pilot":
                raise ValueError("Cannot replace committee inventory with demo records")
            if prior["coverage"] != "pilot" and (
                    meetings["indexed"] < prior["indexed"] * 0.98 or
                    (meetings["pending"] and (not prior["pending"] or
                     meetings["indexed"] - meetings["pending"] < prior["indexed"] - prior["pending"]))):
                raise ValueError("Committee coverage regressed. Rebuild the cache or check upstream changes.")
            if meetings["pending"] and {m["id"] for m in prior["meetings"]} - {m["id"] for m in meetings["meetings"]}:
                raise ValueError("Incomplete committee backfill would drop published meetings")
        outputs["committee-meetings"] = meetings
    if "publications" in selected:
        replay = current("congress-sources")["sources"] if src.offline and (DATA / "printed-hearings.json").exists() else None
        selected_events = {r["id"]: r for r in current("committee-meetings")["meetings"]}
        volumes = collect_volumes(src, congresses, selected_events, replay=replay)
        if (DATA / "printed-hearings.json").exists():
            prior = current("printed-hearings")
            if (volumes["indexed"] < prior["indexed"] * 0.98 or
                    set(volumes["incomplete"]) & {v["id"] for v in prior["volumes"]}):
                raise ValueError("Published hearing coverage regressed")
        outputs["printed-hearings"] = volumes
    prefixes = tuple(prefix for stage in selected for prefix in STAGES[stage][1])
    sources = {k: v for k, v in manifest["sources"].items() if not k.startswith(prefixes)}
    sources.update(src.used)
    manifest.update(asOf=str(as_of()), sources=dict(sorted(sources.items())))
    outputs["congress-sources"] = manifest
    for filename, dataset in outputs.items():
        save(DATA / f"{filename}.json", dataset)
    print("Refreshed", ", ".join(selected), "from", len(src.used), "source checks")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--offline", action="store_true", help="Verify and replay archived files without network access")
    parser.add_argument("--only", choices=STAGES, help="Refresh a single source against existing validated exports")
    args = parser.parse_args()
    build(Sources(offline=args.offline), args.only)

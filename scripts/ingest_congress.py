"""Build data/bills.json, data/votes.json and data/legislators.json.

Sources: GovInfo BILLSTATUS and BILLS bulk data (119th Congress), Clerk of the House and
Senate roll-call XML, the @unitedstates legislator files, and the Federal Register API.
A bill is included when a title names an AI term, or the Library of Congress assigned it
the subject "Artificial intelligence" AND a title or summary mentions one.
"""

from __future__ import annotations

import html
import json
import os
import re
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from datetime import date, datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = Path(os.environ.get("CONGRESS_CACHE", ROOT / ".cache" / "congress"))
CONGRESS = 119
TYPES = ["hr", "s", "hjres", "sjres", "hconres", "sconres", "hres", "sres"]
UA = {"User-Agent": "congress-tracker/1.0 (public research)"}

AI_TITLE = re.compile(
    r"artificial intelligence|(?<![A-Za-z.])A\.?I\.?(?![A-Za-z])|machine learning|deep ?fake|\bgenerative (?:AI|artificial intelligence|models?)\b|large language model|foundation model|"
    r"frontier model|chatbot|algorithmic|automated decision|data center|chip security|OVERWATCH|GAIN AI|FRONTIER Act|digital replica|NO FAKES|remote access security",
    re.I,
)
AI_BODY = re.compile(r"artificial intelligence|machine learning|generative AI|chatbot|deepfake", re.I)
AI_SUBJECT = {"Artificial intelligence"}
# Large vehicles that carried AI provisions; kept for the provision histories.
VEHICLES = {"hr1", "s1071", "hr3838", "s2296", "hr8800", "s4784", "hr11244"}

SITE = {
    "hr": "house-bill", "s": "senate-bill", "hjres": "house-joint-resolution", "sjres": "senate-joint-resolution",
    "hconres": "house-concurrent-resolution", "sconres": "senate-concurrent-resolution", "hres": "house-resolution", "sres": "senate-resolution",
}
LABEL = {"hr": "H.R.", "s": "S.", "hjres": "H.J.Res.", "sjres": "S.J.Res.", "hconres": "H.Con.Res.", "sconres": "S.Con.Res.", "hres": "H.Res.", "sres": "S.Res."}


def get(url: str, target: Path) -> Path:
    if target.exists() and not os.environ.get("CONGRESS_REFRESH"):
        return target
    target.parent.mkdir(parents=True, exist_ok=True)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300) as response:
                target.write_bytes(response.read())
            return target
        except OSError as error:
            if attempt == 3:
                raise
            print("retry", url, error)
            time.sleep(4 * 2**attempt)
    return target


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


def parse_bill(root: ET.Element, kind: str) -> dict | None:
    bill = root.find("bill")
    if bill is None:
        return None
    number = bill.findtext("number") or ""
    slug = f"{kind}{number}"
    titles = [t.findtext("title") or "" for t in bill.findall("titles/item")]
    official = bill.findtext("title") or ""
    summaries = [s for s in bill.findall("summaries/summary")]
    summary = plain(summaries[-1].findtext("text") or summaries[-1].findtext("cdata/text")) if summaries else ""
    subjects = [e.text or "" for e in bill.findall(".//legislativeSubjects/item/name")]
    named = next((m for t in [official, *titles] if (m := AI_TITLE.search(t))), None)
    tagged = bool(AI_SUBJECT & set(subjects)) and AI_BODY.search(" ".join([official, *titles, summary]))
    if slug not in VEHICLES and not named and not tagged:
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
                votes.append({"url": url, "chamber": vote.findtext("chamber"), "roll": vote.findtext("rollNumber"), "date": (vote.findtext("date") or "")[:10], "question": text[:300]})
        if (date, text) in seen:
            continue
        seen.add((date, text))
        actions.append({"date": date, "text": text})

    amendments = []
    for item in bill.findall("amendments/amendment"):
        purpose = plain(item.findtext("purpose") or item.findtext("description"))
        amendment_votes = [
            {"url": v.findtext("url"), "chamber": v.findtext("chamber"), "roll": v.findtext("rollNumber"), "date": (v.findtext("date") or "")[:10]}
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
                "votes": amendment_votes,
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
        "label": f"{LABEL[kind]} {number}",
        "title": display,
        "officialTitle": official,
        "aliases": sorted(set(titles) - {"", display, official}),
        "inclusionReason": ("Large bill tracked for AI provisions" if slug in VEHICLES else
                            f"Title mentions “{named.group().strip()}”" if named else
                            "Artificial intelligence subject and related title or summary"),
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
            {"slug": f"{(r.findtext('type') or '').lower()}{r.findtext('number')}", "title": r.findtext("title"), "relation": r.findtext("relationshipDetails/item/type")}
            for r in bill.findall("relatedBills/item")
            if r.findtext("congress") == str(CONGRESS)
        ][:12],
        "stage": stage(actions, bill.find("laws/item") is not None, bill.findtext("originChamber") or ""),
        "latestAction": {"date": bill.findtext("latestAction/actionDate"), "text": plain(bill.findtext("latestAction/text"))},
        "url": f"https://www.congress.gov/bill/{CONGRESS}th-congress/{SITE[kind]}/{number}",
        "vehicle": slug in VEHICLES,
    }


def vote_record(url: str) -> dict | None:
    name = re.sub(r"[^A-Za-z0-9]+", "_", url)[-120:] + ".xml"
    try:
        root = ET.fromstring(get(url, CACHE / "votes" / name).read_bytes())
    except (OSError, ET.ParseError) as error:
        print("vote unavailable", url, error)
        return None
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


def federal_register() -> list[dict]:
    """Presidential documents and rules whose title names AI, since January 2025."""
    title_terms = re.compile(
        r"artificial intelligence|super intelligence|(?<![A-Za-z.])AI(?![A-Za-z])|advanced computing|data center|"
        r"integrated circuit|semiconductor|genesis mission|ratepayer protection pledge",
        re.I,
    )
    found = []
    for kind in ("PRESDOCU", "RULE", "PRORULE", "NOTICE"):
        params = [
            ("per_page", "200"),
            ("order", "newest"),
            ("conditions[term]", '"artificial intelligence"'),
            ("conditions[publication_date][gte]", "2025-01-01"),
            ("conditions[type][]", kind),
            *[("fields[]", f) for f in ("title", "type", "publication_date", "html_url", "agencies", "abstract", "document_number", "comments_close_on", "docket_ids")],
        ]
        for page in range(1, 11):
            url = "https://www.federalregister.gov/api/v1/documents.json?" + urllib.parse.urlencode([*params, ("page", str(page))])
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as response:
                data = json.load(response)
            for doc in data.get("results") or []:
                if not title_terms.search(doc["title"]):
                    continue
                found.append(
                    {
                        "id": doc["document_number"],
                        "title": doc["title"],
                        "type": doc["type"],
                        "date": doc["publication_date"],
                        "url": doc["html_url"],
                        "agencies": [a.get("name") for a in doc.get("agencies") or [] if a.get("name")],
                        "abstract": (doc.get("abstract") or "")[:600],
                        # Published notice corrects impossible pre-publication API date.
                        # https://www.govinfo.gov/content/pkg/FR-2026-11-19/html/2026-23539.htm
                        "commentsClose": ("2027-01-19" if doc["document_number"] == "2026-23539"
                                          and doc.get("comments_close_on") == "2026-01-19"
                                          else doc.get("comments_close_on")),
                        "docket": (doc.get("docket_ids") or [None])[0],
                    }
                )
            if page >= (data.get("total_pages") or 1):
                break
    found.sort(key=lambda d: d["date"], reverse=True)
    return found


def main() -> None:
    bills = []
    for kind in TYPES:
        path = get(f"https://www.govinfo.gov/bulkdata/BILLSTATUS/{CONGRESS}/{kind}/BILLSTATUS-{CONGRESS}-{kind}.zip", CACHE / f"st-{CONGRESS}-{kind}.zip")
        with zipfile.ZipFile(path) as archive:
            for name in archive.namelist():
                parsed = parse_bill(ET.fromstring(archive.read(name)), kind)
                if parsed:
                    bills.append(parsed)
    bills.sort(key=lambda b: (b["latestAction"]["date"] or "", b["slug"]), reverse=True)
    print("bills", len(bills))

    people_url = "https://unitedstates.github.io/congress-legislators/"
    current = json.loads(get(people_url + "legislators-current.json", CACHE / "legislators-current.json").read_text())
    historical = json.loads(get(people_url + "legislators-historical.json", CACHE / "legislators-historical.json").read_text())
    committees = json.loads(get(people_url + "committees-current.json", CACHE / "committees-current.json").read_text())
    membership = json.loads(get(people_url + "committee-membership-current.json", CACHE / "committee-membership-current.json").read_text())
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
                "current": person in current,
                "committees": by_committee.get(ids["bioguide"], []),
                "url": f"https://www.congress.gov/member/{ids['bioguide']}",
            }
        )
    seen: dict[str, int] = {}
    for item in legislators:
        seen[item["slug"]] = seen.get(item["slug"], 0) + 1
        if seen[item["slug"]] > 1:
            item["slug"] = f"{item['slug']}-{item['state'].lower()}"

    lis = {p["lis"]: p["id"] for p in legislators if p["lis"]}
    votes = []
    for bill in bills:
        listed = [(v, None) for v in bill["votes"]] if not bill["vehicle"] else []
        listed += [(v, a) for a in bill["amendments"] for v in a["votes"]]
        for vote, amendment in listed:
            record = vote_record(vote["url"])
            if not record:
                continue
            positions = {(lis.get(k) if record["idType"] == "lis" else k): v for k, v in record["members"].items()}
            votes.append(
                {
                    "id": f"{(vote['chamber'] or '').lower()}-{vote['date'][:4]}-{vote['roll']}",
                    "bill": bill["slug"],
                    "amendment": amendment["number"] if amendment else None,
                    "purpose": amendment["purpose"] if amendment else None,
                    "chamber": vote["chamber"],
                    "roll": vote["roll"],
                    "date": vote["date"],
                    "question": record["question"],
                    "subject": record["subject"],
                    "result": record["result"],
                    "yes": record["yes"],
                    "no": record["no"],
                    "url": vote["url"],
                    "members": {k: v for k, v in positions.items() if k},
                }
            )
    unique = list({(v["id"], v["bill"], v["amendment"]): v for v in votes}.values())
    print("votes", len(unique))

    stamp = datetime.now(timezone.utc).date().isoformat()
    data = ROOT / "data"
    data.joinpath("bills.json").write_text(json.dumps({"retrievedAt": stamp, "congress": CONGRESS, "bills": bills}, ensure_ascii=False))
    data.joinpath("votes.json").write_text(json.dumps(unique, ensure_ascii=False))
    data.joinpath("legislators.json").write_text(json.dumps(legislators, ensure_ascii=False))
    register = federal_register()
    data.joinpath("federal-register.json").write_text(json.dumps(register, ensure_ascii=False, indent=0))
    print("legislators", len(legislators), "federal register", len(register))


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Build evidence for Lobbied's outside-firm map, retaining LD-2 activity boundaries.

Use scripts/ingest_lda.py's filings.jsonl and tracked.jsonl in LDA_CACHE for
published lobbyist IDs. Run python3 scripts/build_network_evidence.py --download
to cache the House's quarterly XML archives and any needed original prints.
Rebuild offline without --download. The bulk House files do not supply IDs.
"""

from __future__ import annotations

import argparse
import json
import re
import time
import urllib.request
import zipfile
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from xml.etree import ElementTree as ET

if __package__:
    from .build_snapshot import CACHE, ROOT, bill_refs, clean_text, match_categories
else:
    from build_snapshot import CACHE, ROOT, bill_refs, clean_text, match_categories

DATA = ROOT / "data"
OUT = DATA / "network-evidence.json"
HOUSE = "https://disclosurespreview.house.gov/data/LD/"
ISSUES = "https://lda.gov/api/v1/constants/filing/lobbyingactivityissues/"
CHAMBERS = {
    "U.S. SENATE": "Senate", "SENATE": "Senate",
    "U.S. HOUSE OF REPRESENTATIVES": "House", "HOUSE OF REPRESENTATIVES": "House",
}


def key(text):
    return re.sub(r"[^A-Z0-9]", "", clean_text(text).upper().replace("&", " AND "))


def eligible(row):
    if row["orgType"] not in ("tech-company", "venture") or "ai" not in row["categories"]:
        return False
    if not (row["lobbiedHouse"] or row["lobbiedSenate"]):
        return False
    if not key(row["registrantName"]) or key(row["registrantName"]) == key(row["clientName"]):
        return False
    return not row["selfFiled"] if row.get("selfFiled") is not None else row.get("amountKind") != "expenses"


def download(url, path):
    request = urllib.request.Request(url, headers={"User-Agent": "Lobbied.org (public disclosure research)"})
    with urllib.request.urlopen(request, timeout=120) as res:
        path.write_bytes(res.read())


def person(parts, covered):
    return {"name": clean_text(" ".join(filter(None, parts))), "covered": clean_text(covered) or None}


def activity(code, description, entities, people):
    return {"code": code, "description": clean_text(description),
            "entities": clean_text(entities).split(", "),
            "lobbyists": [p for p in people if p["name"]]}


def xml_pages(doc):
    for section in doc.findall("alis/ali_info"):
        code = clean_text(section.findtext("issueAreaCode"))
        if code:
            people = [person([p.findtext("lobbyist" + k) for k in ("FirstName", "LastName", "Suffix")],
                             p.findtext("coveredPosition")) for p in section.findall("lobbyists/lobbyist")]
            yield activity(code, section.findtext("specific_issues/description"),
                           section.findtext("federal_agencies"), people)


def house_records(wanted, fetch):
    # The XML filenames are House document numbers, not LDA UUIDs. Never
    # attribute a record on names alone, or take the first ambiguous match.
    by_time = defaultdict(list)
    for row in wanted.values():
        if row["posted"]:
            dt = datetime.fromisoformat(row["posted"])
            stamp = f"{dt.month}/{dt.day}/{dt.year} {dt.hour % 12 or 12}:{dt:%M:%S %p}"
            by_time[row["periodId"], stamp.encode()].append(row)
    matches = defaultdict(list)
    for period in sorted({r["periodId"] for r in wanted.values()}, reverse=True):
        year, q = period.split("-q")
        quarter = ("1st", "2nd", "3rd", "4th")[int(q) - 1]
        archive = CACHE / f"{year}_{quarter}Quarter_XML.zip"
        if not archive.exists() and fetch:
            download(HOUSE + archive.name, archive)
        if not archive.exists():
            continue
        with zipfile.ZipFile(archive) as records:
            for filename in records.namelist():
                raw = records.read(filename)
                stamp = re.search(rb"<signedDate>(.+?)</signedDate>", raw)
                if not stamp or not (rows := by_time.get((period, stamp[1]))):
                    continue
                doc = ET.fromstring(raw)
                for row in rows:
                    if (key(doc.findtext("organizationName")) == key(row["registrantName"])
                            and key(doc.findtext("clientName")) == key(row["clientName"])):
                        pages = list(xml_pages(doc))
                        if pages and valid_pages(row, pages):
                            matches[row["uuid"]].append((Path(filename).stem, pages))
    return {uid: choices[0] for uid, choices in matches.items() if len(choices) == 1}


def printed_pages(uid, fetch):
    path = CACHE / (uid + ".html")
    if not path.exists() and fetch:
        time.sleep(0.5)
        download(f"https://lda.gov/filings/public/filing/{uid}/print/", path)
    if not path.exists():
        return
    for section in path.read_text().split("15. General issue area code ")[1:]:
        code = section.split("</p>")[0].strip()
        if not code:
            continue
        fields = re.findall(r'<p class="lightbox">(.*?)</p>', section, re.S)
        if len(fields) < 2 or "18. Name of each individual" not in section:
            raise ValueError(f"Cannot parse activity on {uid}")
        people = []
        for row in re.findall(r"<tr>(.*?)</tr>", section.split("19. Interest")[0], re.S):
            cells = re.findall(r'<div class="lightbox">(.*?)</div>', row, re.S)
            if cells:
                people.append(person(cells[:3], cells[3]))
        yield activity(code, re.sub(r"<br\s*/?>", " ", fields[0]), fields[1], people)


def valid_pages(filing, pages):
    # Some historical snapshot labels are broader than the current AI terms.
    # Keep verified evidence even if no individual activity matches those terms.
    text = " ".join(clean_text(p["description"]) for p in pages)
    entities = {CHAMBERS.get(e) for p in pages for e in p["entities"]}
    excerpt = key(filing["excerpt"])
    return (bool(excerpt) and excerpt in key(text)
            and ("House" in entities) == filing["lobbiedHouse"]
            and ("Senate" in entities) == filing["lobbiedSenate"])


def cached_api(wanted):
    for filename in ("filings.jsonl", "tracked.jsonl"):
        path = CACHE / filename
        if path.exists():
            with path.open() as records:
                for line in records:
                    row = json.loads(line)
                    uid = row["filing_uuid"]
                    if uid in wanted and valid_pages(wanted[uid], row["activities"]):
                        yield uid, row["activities"]


def page_keys(pages):
    return Counter((p["code"], key(p["description"])) for p in pages)


def build(fetch=False):
    CACHE.mkdir(exist_ok=True, parents=True)
    snapshot = json.loads((DATA / "snapshot.json").read_text())
    wanted = {f["uuid"]: f for f in snapshot["filings"] if eligible(f)}
    bills = {b["slug"]: b for b in json.loads((DATA / "bills.json").read_text())["bills"]}
    reviewed = json.loads((DATA / "firm-filing-bills.json").read_text())
    held = json.loads((DATA / "held-bill-references.json").read_text())
    issues_path = CACHE / "areas.json"
    if not issues_path.exists() and fetch:
        with urllib.request.urlopen(ISSUES, timeout=30) as response:
            issues_path.write_text(json.dumps({r["value"]: r["name"] for r in json.load(response)}))
    issues = json.loads(issues_path.read_text()) if issues_path.exists() else {}
    api = dict(cached_api(wanted))
    house = house_records(wanted, fetch)

    reports, documents, sources = {}, {}, Counter()
    people, activities = {}, {}
    for uid, row in sorted(wanted.items()):
        document, pages = house.get(uid, (None, []))
        # Prefer ID-bearing records only when every activity is accounted for.
        if uid in api and (not pages or page_keys(pages) == page_keys(api[uid])):
            pages = api[uid]
            sources["api"] += 1
        elif pages:
            documents[uid] = document
            sources["house"] += 1
        else:
            pages = list(printed_pages(uid, fetch))
            if not pages or not valid_pages(row, pages):
                sources["unavailable"] += 1
                continue
            sources["print"] += 1
        # The map cannot reintroduce references held back by the Bills directory.
        accepted = set(row.get("bills", reviewed.get(uid, []))) - set(held.get(uid, {}))
        reports[uid] = []
        for page in pages:
            code = page["code"]
            if page.get("issue"):
                issues[code] = page["issue"]
            text = clean_text(page["description"])
            entities = tuple(CHAMBERS.get(e, e) for e in page["entities"] if e)
            refs = tuple(b for b in bill_refs(text, bills, row["posted"], row["periodId"]) if b in accepted)
            persons = []
            for p in page["lobbyists"]:
                name = clean_text(p["name"])
                if name:
                    if name.isupper():
                        name = name.title()
                    covered = clean_text(p["covered"])
                    if covered.lower() in ("n/a", "none", "unknown"):
                        covered = ""
                    item = (p.get("id"), name, covered or None)
                    persons.append(people.setdefault(item, len(people)))
            entry = (code, text, "ai" in match_categories(text), entities, refs, tuple(persons))
            reports[uid].append(activities.setdefault(entry, len(activities)))
    if not reports:
        raise ValueError("No matching source records. Use --download or set LDA_CACHE.")
    print(len(reports), "of", len(wanted), "reports", dict(sources), len(activities), "distinct activities")
    return {
        "retrievedAt": datetime.now(timezone.utc).date().isoformat(),
        "sources": {"house": HOUSE, "api": "https://lda.gov/api/v1/filings/",
                    "print": "https://lda.gov/filings/public/filing/{uuid}/print/"},
        "issues": {code: issues[code] for code in sorted({a[0] for a in activities}) if code in issues},
        "people": list(people), "activities": list(activities),
        "reports": reports, "houseDocuments": documents,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--download", action="store_true", help="Download missing public archives and LD-2 prints")
    result = build(parser.parse_args().download)
    OUT.write_text(json.dumps(result, separators=(",", ":"), ensure_ascii=False) + "\n")

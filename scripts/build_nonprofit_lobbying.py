#!/usr/bin/env python3
"""Refresh the five pilot profiles from LDA client searches and printed LD-2s.

Run python3 scripts/build_nonprofit_lobbying.py. A registration does not
establish reportable work. Group quarterly reports by client and registrant
before selecting the latest version, including terminations and corrections.
"""

from __future__ import annotations

import json
import re
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

from build_snapshot import bill_refs, clean_text, match_categories
from ingest_lda import API_KEY, BASE, MIN_INTERVAL, UA

DATA = Path(__file__).resolve().parents[1] / "data"
OUTPUT = DATA / "nonprofit-lobbying.json"
YEARS = (2025, 2026)
QUARTERS = ("first_quarter", "second_quarter", "third_quarter", "fourth_quarter")

# Client IDs are specific to each registrant. Review new pairs before adding
# them, even when the client text looks right (e.g. Public First PAC).
# Value is (registrant ID, client ID) -> income to firm or client expenses.
CLIENTS = {
    "public-knowledge": ("Public Knowledge", {(315012, 185295): "expenses"}),
    "code-org": ("Code.org", {(297294, 179653): "income"}),
    "future-of-life-institute": ("Future of Life Institute", {
        (36105, 57083): "income", (401108759, 71907): "income",
    }),
    "americans-for-responsible-innovation": ("Americans for Responsible Innovation", {
        (401108415, 59694): "expenses", (320918, 59683): "income",
        (296271, 66454): "income", (401110447, 71710): "income",
    }),
    "public-first-action": ("Public First Action", {}),
}
ALIASES = {"code-org": ("CodeAI", "Code AI")}

# Reviewed line 16 contacts, keyed by immutable filing UUID and issue code.
# These can be offices or staff. Leave ambiguous names, misspellings and
# inconsistent titles in the transcription alone. Never infer a contact from
# a chamber, bill sponsor, or a lobbyist's former job on line 18.
CONTACTS = {
    "fd866c73-e01d-4480-af83-032fd562ad06": {
        "TEC": "B001300 M001163 C000127 L000570 W000805",
        "CPT": "K000389 J000298 K000367",
        "SCI": "D000622 L000570",
    },
    "e0ba7eaa-8300-434f-921b-2a526935db46": {
        "TEC": "B001300 M001163 C000127 L000570 W000805",
        "CPT": "S001193 F000478 L000571 C000127 B001303",
        "SCI": "K000367 L000570 B001303 S001194 S001232",
    },
    "b9932cd2-6c32-4d07-9f67-a77f50e6aa81": {
        "TEC": "T000482 M001226 S000148 L000570 F000463",
        "CPT": "S001205 C001110 N000002",
        "SCI": "O000019 B001292 M001227 T000482",
    },
    "603fa347-b923-4779-b316-440c81687ddd": {
        "TEC": "T000482 M001226 M001227 S000148 L000570 F000463",
        "CPT": "N000002 C001110 L000583 G000568 T000476 P000145 K000401 F000471 F000478 G000603",
        "SCI": "M001227 K000389 L000582",
    },
    "4bfcab86-5ff1-43e1-ae18-3fb404e183ae": {
        "TEC": ("F000463 R000608 M000133 K000367 C000127 K000394 L000570 S001198 T000250 "
                "S001194 B001230 B001303 C001098 S001232 C001047 B001300 C001067 B001292 "
                "H001067 P000597 P000034 R000599 R000622 M001163 M001226"),
        "CPT": ("C001056 L000570 T000250 F000463 M001163 C001098 B001277 T000476 "
                "K000393 H001089 F000478 B001322 F000471"),
        "SCI": "M001163 S001145 M001226 K000367 G000386 B001288",
        "COM": "S001200 H001093 O000019 M001227 C001067",
    },
    "39a5c0fc-fb4d-42a2-aa81-46d5f4e1808c": {
        "CPT": "B001318 J000298 M001217 M001208 K000400 G000603 L000582 W000800 C001088 F000477 V000134",
        "TEC": ("S001198 W000800 C001047 K000367 F000463 R000608 L000570 R000584 "
                "C001067 J000305 L000598 M001232 B001322 M001240 R000606 M001188 T000482 A000375"),
        "SCI": "S001194 M000133 T000482 C001067 G000386 K000367 W000779",
    },
    "1a1df71a-c08a-4e7f-8fe8-c6fa90f6c53f": {
        "CPT": "C001131",
        "SCI": "S001194 M000133 P000145 T000482 K000367 W000779 C001098 C000127",
    },
}


def read_url(url: str) -> str:
    if urllib.parse.urlsplit(url).hostname != "lda.gov" or not url.startswith("https://"):
        raise ValueError("Unexpected LDA URL")
    headers = {"User-Agent": UA}
    if url.startswith(BASE):
        time.sleep(MIN_INTERVAL)
        headers["Accept"] = "application/json"
        if API_KEY:
            headers["Authorization"] = f"Token {API_KEY}"
    else:
        time.sleep(0.5)
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=25) as res:
                return res.read().decode()
        except urllib.error.HTTPError as exc:
            if attempt == 2 or exc.code not in (429, 500, 502, 503, 504):
                raise
            time.sleep(int(exc.headers.get("Retry-After", "30" if exc.code == 429 else "5")))
    raise ValueError("LDA request failed")


def mentions(name: str, text: str) -> bool:
    def plain(s: str) -> str:
        return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return bool(re.search(r"\b" + re.escape(plain(name)) + r"\b", plain(text), re.I))


def activity(uuid, code, section, issues, members, bills):
    # The API omits both issue pages on BG Advocacy's 2026 reports. Use the
    # actual printed disclosures, retaining line breaks between different asks.
    fields = re.findall(r'<p class="lightbox">(.*?)</p>', section, re.S)
    if len(fields) < 2 or "18. Name of each individual" not in section:
        raise ValueError("Incomplete lines 16–18")
    paragraphs = [clean_text(p) for p in re.split(r"<br\s*/?>", fields[0])]
    if uuid == "c86e7052-21aa-441a-9f1c-5701353eccfe" and code == "SCI":
        paragraphs = re.split(r"(?<=\.) (?=Issues related to)", " ".join(paragraphs).strip())
    description = "\n".join(filter(None, paragraphs))
    ai_text = "\n".join(p for p in paragraphs if "ai" in match_categories(p))
    contacts = CONTACTS.get(uuid, {}).get(code, "").split()
    if not all(mentions(members[key], description) for key in contacts):
        raise ValueError("Contact needs review")
    agencies = {"U.S. HOUSE OF REPRESENTATIVES": "House", "U.S. SENATE": "Senate"}
    entities = [agencies.get(s, s) for s in clean_text(fields[1]).split(", ") if s]
    lobbyists = []
    for row in re.findall(r"<tr>(.*?)</tr>", section.split("19. Interest")[0], re.S):
        cells = re.findall(r'<div class="lightbox">(.*?)</div>', row, re.S)
        if cells and (name := clean_text(" ".join(cells[:3]))):
            lobbyists.append(name)
    return {
        "code": code, "issue": issues.get(code, code), "description": description,
        "ai": bool(ai_text), "aiDescription": ai_text if ai_text and ai_text != description else None,
        "entities": entities, "lobbyists": lobbyists, "memberIds": contacts,
        "aiMemberIds": [key for key in contacts if mentions(members[key], ai_text)],
        "billSlugs": bill_refs(description, bills),
    }


def report(slug, versions, issues, members, bills):
    versions.sort(key=lambda r: datetime.fromisoformat(r["dt_posted"]))
    r = versions[-1]
    uuid, url = r["filing_uuid"], r["filing_document_url"]
    client, registrant = r["client"], r["registrant"]
    kind = CLIENTS[slug][1][registrant["id"], client["id"]]
    html = read_url(url)
    if "LOBBYING REPORT" not in html or "11. No Lobbying Issue Activity" not in html:
        raise ValueError("LD-2 form unavailable")
    no_activity = bool(re.search(r"No Lobbying Issue Activity <input[^>]* checked", html))
    amount = float(r[kind]) if r[kind] is not None else None
    bounds = re.findall(r'Less than \$5,000</td>\s*<td><input([^>]+)>', html)
    under_limit = len(bounds) == 2 and "checked" in bounds[int(kind == "expenses")]
    if amount is not None and (under_limit or f"{amount:,.2f}" not in html):
        raise ValueError("Amount requires review")
    if no_activity != ("No Activity" in r["filing_type_display"]):
        raise ValueError("Activity status requires review")
    activities = []
    for section in html.split("15. General issue area code ")[1:]:
        code = section.split("</p>")[0].strip()
        if code:
            activities.append(activity(uuid, code, section, issues, members, bills))
    if bool(activities) == no_activity:
        raise ValueError("Issue pages require review")
    # Print and API can order pages differently. Check comparable fields
    # without dropping extra pages present only in the disclosure itself.
    for source in r["lobbying_activities"]:
        if not any(
            a["code"] == source["general_issue_code"]
            and clean_text(a["description"]) == clean_text(source["description"])
            and len(a["entities"]) == len(source["government_entities"])
            and len(a["lobbyists"]) == len(source["lobbyists"])
            for a in activities
        ):
            raise ValueError("Printed report and API disagree")
    return {
        "slug": slug, "uuid": uuid, "documentUrl": url, "posted": r["dt_posted"],
        "periodId": f'{r["filing_year"]}-q{QUARTERS.index(r["filing_period"]) + 1}',
        "clientId": client["id"], "clientName": client["name"],
        "registrantId": registrant["id"], "registrantName": registrant["name"],
        "amended": "Amendment" in r["filing_type_display"], "terminationDate": r["termination_date"],
        "superseded": [v["filing_uuid"] for v in versions[:-1]], "noActivity": no_activity,
        "amountKind": kind, "amount": amount,
        "amountNote": None if amount is not None else ("Less than $5,000" if under_limit else "Undisclosed"),
        "ai": any(a["ai"] for a in activities),
        "activities": sorted(activities, key=lambda a: not a["ai"]),
    }


def search(url):
    """Iterate all pages. Calling code records the year only after the last page."""
    while url:
        data = json.loads(read_url(url))
        yield from data["results"]
        url = data["next"]


def build():
    members = {m["id"]: m["last"] for m in json.loads((DATA / "legislators.json").read_text())}
    bills = {b["slug"] for b in json.loads((DATA / "bills.json").read_text())["bills"]}
    today = datetime.now(timezone.utc).date()
    coverage, rows = {}, []
    for slug, (name, pairs) in CLIENTS.items():
        groups, issues, gaps, searched, queries = defaultdict(dict), {}, [], [], []
        for year in YEARS:
            complete = True
            for term in (name, *ALIASES.get(slug, ())):
                url = BASE + "?" + urllib.parse.urlencode({"client_name": term, "filing_year": year})
                queries.append(url)
                try:
                    for r in search(url):
                        pair = r["registrant"]["id"], r["client"]["id"]
                        if pair not in pairs or r["filing_year"] != year:
                            gaps.append(f'{year} client match awaiting review ({r["filing_uuid"]}).')
                            continue
                        for a in r["lobbying_activities"]:
                            issues[a["general_issue_code"]] = a["general_issue_code_display"]
                        if "Quarter" in r["filing_type_display"] and r["filing_period"] in QUARTERS:
                            groups[pair, year, r["filing_period"]][r["filing_uuid"]] = r
                except (OSError, ValueError, KeyError) as exc:
                    complete = False
                    gaps.append(f"{year} search for {term} incomplete ({type(exc).__name__}).")
            if complete:
                searched.append(year)
        for (_, year, quarter), group in groups.items():
            try:
                rows.append(report(slug, list(group.values()), issues, members, bills))
            except (OSError, ValueError, KeyError) as exc:
                latest = max(group.values(), key=lambda r: r["dt_posted"])
                gaps.append(
                    f'{year} Q{QUARTERS.index(quarter)+1} report from {latest["registrant"]["name"]} '
                    f'could not be verified ({latest["filing_uuid"]}, {type(exc).__name__}).'
                )
        coverage[slug] = {"searchedYears": searched, "searchUrls": queries, "gaps": gaps}
    quarter = (today.month - 1) // 3 + 1
    through = f"{today.year}-q{quarter - 1}" if quarter > 1 else f"{today.year - 1}-q4"
    return {
        "checkedAt": today.isoformat(), "coverage": coverage,
        "throughPeriod": min(through, f"{max(YEARS)}-q4"),
        "partialPeriod": f"{today.year}-q{quarter}" if today.year in YEARS else None,
        "filings": sorted(rows, key=lambda r: (r["periodId"], r["posted"]), reverse=True),
    }


if __name__ == "__main__":
    snapshot = build()
    gaps = [gap for c in snapshot["coverage"].values() for gap in c["gaps"]]
    if gaps and OUTPUT.exists():
        raise SystemExit("Previous export retained.\n" + "\n".join(gaps))
    OUTPUT.write_text(json.dumps(snapshot, indent=2, ensure_ascii=False) + "\n")
    print(f'{len(snapshot["filings"])} LD-2s, {len(gaps)} gaps. Wrote {OUTPUT}')

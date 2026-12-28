"""Build data/fec.json and data/financial-network.json from a cycle-scoped, reproducible source manifest.

FEC bulk files and verified periodic filings supply separate categories.
  superPacs      receipts and independent expenditures of tracked AI super PACs
  companyPacs    corporate PAC contributions to candidates (type 24K)
  orgGifts       selected receipts reported in an organization’s name
  execGifts      contributions of the named executives in data/executives.json
  financial-network.json  itemized PAC checks, reviewed funding paths and separate independent spending
  employeeGifts  totals from individuals who listed a tracked company as employer
  employerCampaigns  separate itemized individual receipts by employer and campaign

Transfers between two tracked super PACs are reported separately and are never
added to outside receipts, so the same dollar is counted once.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import os
import re
import urllib.error
import zipfile
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path

if __package__:
    from .financial_network import build_network, candidate_index, expenditure_candidate, funding_paths, with_committee_transfers
    from .fec_individuals import index_individuals
    from .fec_schedule import classify_organizations, load_periodic, reconcile, cents, receipt_class
    from .fec_sources import API, BULK, request, Sources, cycle_dates, download_list, write_json
else:
    from financial_network import build_network, candidate_index, expenditure_candidate, funding_paths, with_committee_transfers
    from fec_individuals import index_individuals
    from fec_schedule import classify_organizations, load_periodic, reconcile, cents, receipt_class
    from fec_sources import API, BULK, request, Sources, cycle_dates, download_list, write_json

ROOT = Path(__file__).resolve().parents[1]
CACHE = Path(os.environ.get("FEC_CACHE", ROOT / ".cache" / "fec"))
DATA = ROOT / "data"
CYCLE = 2026


def rows(archive: Path):
    with zipfile.ZipFile(archive) as zf:
        names = [n for n in zf.namelist() if "/" not in n]
        if len(names) != 1:
            raise ValueError(f"Ambiguous archive members in {archive.name}")
        name = names[0]
        with zf.open(name) as raw:
            for line in io.TextIOWrapper(raw, encoding="latin-1", newline="\n"):
                yield line.rstrip("\r\n").split("|")


def number(value: str | None) -> float:
    return cents(value) / 100


def iso(value: str) -> str | None:
    """FEC bulk dates are MMDDYYYY, DD-MON-YY or MM/DD/YYYY."""
    for fmt in ("%m%d%Y", "%d-%b-%y", "%m/%d/%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(value.strip().title(), fmt).date().isoformat()
        except ValueError:
            continue
    return None


def person_case(name: str) -> str:
    last, _, rest = name.partition(",")
    ordered = f"{rest.strip()} {last.strip()}".strip()
    ordered = re.sub(r"\b(MR|MRS|MS|DR|HON)\.?\b", "", ordered, flags=re.I)
    ordered = re.sub(r"\s+", " ", ordered).strip().title()
    ordered = re.sub(r"\b(Ii|Iii|Iv)\b", lambda m: m.group(1).upper(), ordered)
    # "JACKSON, JESSE L. JR" reads "Jesse L. Jackson Jr."
    return re.sub(r"^(.+?)\s(Jr\.?|Sr\.?|II|III|IV)\s(\S+)$", r"\1 \3 \2", ordered)


def filing_url(image: str) -> str:
    return f"https://docquery.fec.gov/cgi-bin/fecimg/?{image}"


def committee_url(cid: str, cycle=CYCLE) -> str:
    return f"https://www.fec.gov/data/committee/{cid}/?cycle={cycle}"


def authorized_campaigns(links, period=CYCLE):
    """Use only principal/authorized House and Senate committees with one candidate."""
    ids = defaultdict(set)
    for candidate, _, cycle, committee, office, designation, *_ in links:
        if (cycle == str(period) and office in ("H", "S") and candidate.startswith(office)
                and designation in ("A", "P")):
            ids[committee].add(candidate)
    return {cid: next(iter(candidates)) for cid, candidates in ids.items() if len(candidates) == 1}


def add_employer_receipt(receipts, campaigns, company, fields, cycle=CYCLE):
    # Receipt side only. Exclude memos, conduit disbursements and joint fundraisers.
    cid = fields[0]
    if (cid not in campaigns or fields[5] not in ("15", "15E")
            or fields[6] != "IND" or fields[18] == "X"):
        return
    day = iso(fields[13])
    start, end = cycle_dates(cycle)
    if not day or not start <= day <= end:
        return
    # Aggregate without retaining individuals' identities, addresses or occupations.
    key = (company, cid)
    entry = receipts.setdefault(key, dict(entity=company, committeeId=cid, candidateId=campaigns[cid],
                                          count=0, amount=0, last="", employers=set()))
    entry["employers"].add(fields[11].strip())
    entry["amount"] = round(entry["amount"] + number(fields[14]), 2)
    entry["count"] += 1
    entry["last"] = max(entry["last"], day)


# One-based columns 13, 20 and 24 in the PAC and party summary file.
# https://www.fec.gov/campaign-finance-data/pac-and-party-summary-file-description/
def committee_summary(row):
    return {
        "receipts": number(row[5]),
        "disbursements": number(row[12]) if row[12] else None,
        "independentExpenditures": number(row[23]),
        "cashOnHand": number(row[19]) if row[19] else None,
        "through": iso(row[-1]),
    }


def campaign_pacs(records, corp_pacs, candidates, campaigns, cycle=CYCLE):
    """Resolve obsolete IDs via a unique authorized campaign, never a name match."""
    transactions = []
    pac_gifts = defaultdict(lambda: {"amount": 0.0, "count": 0, "last": None})
    seen = set()
    for p in records:
        if p[0] in corp_pacs and p[5] == "24K" and p[19] != "X":
            if not (iso(p[13]) and cycle_dates(cycle)[0] <= iso(p[13]) <= cycle_dates(cycle)[1]):
                continue
            if p[17] and p[18]:
                key = p[0], p[18], p[17]
                if key in seen:
                    raise ValueError(f"Duplicate PAC transaction {key}")
                seen.add(key)
            # A valid historical House ID must survive a subsequent Senate run.
            candidate = p[16] if p[16] in candidates else campaigns.get(p[15])
            if p[16] and candidate and p[16][0] != candidate[0]:
                continue
            if candidate not in candidates or candidates[candidate]["office"] not in ("H", "S"):
                continue
            item = pac_gifts[(p[0], candidate)]
            transactions.append(dict(pac=p[0], candidate=candidate, recipient=p[15],
                                     reported=p[16], election=p[3], date=iso(p[13]),
                                     amount=number(p[14]), image=p[4], file=p[18], transactionId=p[17]))
            item["amount"] += number(p[14])
            item["count"] += 1
            item["last"] = max(filter(None, [item["last"], iso(p[13])]), default=None)
    company_pacs = []
    for (cid, cand), item in pac_gifts.items():
        if item["amount"] <= 0:
            continue
        known = candidates[cand]
        company_pacs.append(
            {
                "committeeId": cid,
                "entity": corp_pacs[cid]["slug"],
                "candidateId": cand,
                "candidate": known["name"],
                "party": known["party"],
                "state": known["state"],
                "district": known["district"],
                "office": known["office"],
                "amount": round(item["amount"], 2),
                "count": item["count"],
                "last": item["last"],
                "sourceUrl": f"https://www.fec.gov/data/disbursements/?committee_id={cid}&two_year_transaction_period={cycle}&recipient_name={known['name'].split()[-1]}",
            }
        )
    company_pacs.sort(key=lambda r: -r["amount"])
    return company_pacs, transactions


def independent_rows(records, super_pacs, candidates, lookup, cycle):
    expenditures = defaultdict(lambda: {"cents": 0, "count": 0, "first": None, "last": None, "reports": set()})
    for r in records:
        if r["spe_id"] not in super_pacs:
            continue
        cand_id = expenditure_candidate(r, lookup)
        if not cand_id or r["sup_opp"] not in ("S", "O"):
            raise ValueError(f"Unresolved candidate or side on {r['file_num']} requires review")
        item = expenditures[(r["spe_id"], cand_id, r["sup_opp"])]
        item["cents"] += cents(r["exp_amo"])
        item["count"] += 1
        date = iso(r["dissem_dt"]) or iso(r["exp_date"])
        if not date:
            raise ValueError(f"Undated expenditure on {r['file_num']}")
        item["first"] = min(filter(None, [item["first"], date]))
        item["last"] = max(filter(None, [item["last"], date]))
        item["name"] = person_case(r["cand_name"])
        item["party"] = r["cand_pty_aff"].title()
        item["seat"] = (r["can_office_state"], r["can_office_dis"], r["can_office"])
        item["reports"].add(r["file_num"])
        item["basis"] = r["basis"]

    independent = []
    for (cid, cand, side), item in expenditures.items():
        if item["cents"] == 0:
            continue
        if item["cents"] < 0:
            raise ValueError(f"Check net negative expenditure for {cid} / {cand}")
        known = candidates.get(cand, {})
        state, district, office = item["seat"]
        independent.append(
            {
                "committeeId": cid,
                "committee": super_pacs[cid]["slug"],
                "candidateId": cand or None,
                "candidate": known.get("name") or item["name"],
                "party": known.get("party") or item["party"][:3].upper(),
                "state": state,
                "district": district,
                "office": office,
                "side": "support" if side == "S" else "oppose",
                "amount": item["cents"] / 100,
                "basis": item["basis"],
                "reports": sorted(item["reports"]),
                "count": item["count"],
                "first": item["first"],
                "last": item["last"],
                "sourceUrl": f"https://www.fec.gov/data/independent-expenditures/?committee_id={cid}&cycle={cycle}"
                + (f"&candidate_id={cand}" if cand else ""),
                "topFilingUrl": f"https://docquery.fec.gov/cgi-bin/forms/{cid}/{max(item['reports'])}/",
            }
        )
    independent.sort(key=lambda r: -r["amount"])
    return independent


def unique_match(patterns, name, exact=False):
    matches = [e for e, rx in patterns if (rx.fullmatch(name) if exact else rx.search(name))]
    return matches[0] if len(matches) == 1 else None


# Candidate name patterns alone include many unrelated people. Confirm the
# employer as an entire reviewed string, independently of occupation and name.
PARTNERSHIP = (r"(?:ANDREESSEN|ANDREESEN|ANDRESSEN|ANDREESSEEN) (?:AND )?HOR[O]?WITZ(?: A16Z)?"
               r"|(?:GENERAL PARTNER )?A16Z(?: CAPITAL MANAGEMENT)?|AH CAPITAL MANAGEMENT|AH PARTNERS")
EMPLOYERS = {
    "greg-brockman": r"OPEN ?AI",
    "sam-altman": r"OPEN ?AI|OAI|Y COMBINATOR",
    "marc-andreessen": PARTNERSHIP,
    "ben-horowitz": PARTNERSHIP,
    "dario-amodei": r"ANTHROPIC",
    "daniela-amodei": r"ANTHROPIC",
    "reid-hoffman": r"GREYLOCK(?: PARTNERS)?",
    "elon-musk": r"SPACE ?X|SPACE EXPLORATION TECHNOLOGIES(?: CORPORA)?",
    "ron-conway": r"SV ANGEL(?: MANAGEMENT)?",
    "joe-lonsdale": r"8VC|EIGHT VC|PALANTIR(?: TECHNOLOGIES)?",
    "sundar-pichai": r"GOOGLE|ALPHABET",
    "brad-smith": r"MICROSOFT(?: CORPORATOIN)?",
    "satya-nadella": r"MICROSOFT",
    "kate-adams": r"APPLE",
    "alex-karp": r"PALANTIR(?: TECHNOLOGIES)?",
    "jensen-huang": r"NVIDIA",
    "mark-zuckerberg": r"FACEBOOK|META(?: PLATFORMS)?",
}


def executive_identity(person, name, employer, occupation, employer_rx):
    slug = person["slug"]
    normalized = re.sub(r"[^A-Z0-9]+", " ", employer.upper()).strip()
    if slug not in EMPLOYERS or not re.fullmatch(
            rf"(?:{EMPLOYERS[slug]})(?: INC| CORP| CORPORATION| LLC| PBC)?", normalized):
        return False
    if slug == "greg-brockman" and not re.match(r"^BROCKMAN, GREG(?:ORY)?\b", name, re.I):
        return False
    return bool(employer_rx.search(f"{employer} {occupation}") or (slug == "sam-altman" and normalized == "OAI"))


class PendingCycle(ValueError):
    """The FEC has not yet published a complete reference period."""


def filing_documents(sources, coverage):
    """Use verified OpenFEC PDF links for the exact periodic reports being replayed."""
    filers = {r["file"]: cid for cid, ledger in coverage.items() for r in ledger["reports"]}
    urls = {}
    for path in sorted((sources.cache / "pages").glob("*.meta")):
        meta = json.loads(path.read_text())
        url = meta["url"]
        if not url.startswith(API + "reports/pac-party/?") or meta["sourceDate"] > sources.cutoff:
            continue
        if hashlib.sha256(url.encode()).hexdigest() != path.stem:
            raise ValueError("Unexpected OpenFEC report page identity")
        raw = path.with_suffix(".json").read_bytes()
        if hashlib.sha256(raw).hexdigest() != meta["sha256"]:
            raise ValueError("Unverified OpenFEC report page")
        for row in json.loads(raw)["results"]:
            number = str(row["file_number"])
            if number not in filers or row["committee_id"] != filers[number]:
                continue
            pdf = row.get("pdf_url") or ""
            match = re.fullmatch(r"https://docquery\.fec\.gov/pdf/([0-9]{3})/([0-9]{18})/\2\.pdf", pdf)
            if match and match[2].endswith(match[1]):
                if urls.setdefault(number, pdf) != pdf:
                    raise ValueError(f"Conflicting OpenFEC document for {number}")
    # Cold replay can have the original .fec files without a cached API page.
    return {n: urls.get(n, f"https://www.fec.gov/data/filings/?committee_id={cid}&file_number={n}")
            for n, cid in filers.items()}


def schedule_a_receipts(sources, super_pacs, coverage, documents):
    """Use the same amended F3X filings as Schedule E, never bulk aliases or rapid notices.

    Some current line 12 transfers and individual gifts were absent from both
    OpenFEC's Schedule A endpoint and the bulk files. Reconcile every filing
    including non-contribution receipts before publishing its donor totals.
    """
    grouped, public_first, controls = {}, [], {}
    for cid, pac in super_pacs.items():
        ledger = coverage[cid]
        counted = Counter()
        for report in ledger["reports"]:
            file = report["file"]
            raw = sources.form(file, report["archive"], report["sha256"])
            rows = csv.reader(io.StringIO(raw.decode("latin-1")), delimiter="\x1c")
            header, cover = next(rows), next(rows)
            if (header[:2] != ["HDR", "FEC"] or not header[2].startswith("8.")
                    or not cover[0].startswith("F3X") or cover[1] != cid
                    or report["committee"] != cid or report["end"] > ledger["through"]):
                raise ValueError(f"Unexpected Schedule A report {file}")
            # F3X line 11(a)(ii) is unitemized. Line 19 includes that
            # amount plus Schedule A, including offsets and other income.
            total = cents(cover[30])
            counted["unitemized"] += total
            seen = set()
            for row in rows:
                if not row or not row[0].startswith("SA"):
                    continue
                row.extend([""] * max(0, 44 - len(row)))
                if row[42] == "X":
                    continue
                line, recipient, tx, entity = row[0], row[1], row[2], row[5]
                date = datetime.strptime(row[19], "%Y%m%d").date().isoformat()
                if (recipient != cid or not tx or tx in seen or not row[20] or
                        not report["start"] <= date <= report["end"] <= sources.cutoff):
                    raise ValueError(f"Unverified Schedule A transaction on {file}")
                seen.add(tx)
                amount = cents(row[20])
                total += amount
                category = receipt_class(line, row[22], False, entity)
                if line == "SA15" or (line == "SA17" and category == "other income or loan"):
                    counted["offsets" if line == "SA15" else "otherIncome"] += amount
                    continue
                if (line not in ("SA11AI", "SA11A", "SA11B", "SA11C", "SA12")
                        and not (line == "SA17" and category in ("contribution", "in-kind"))):
                    raise ValueError(f"Review Schedule A {line} on {file}")
                donor_id = row[25]
                tracked = super_pacs.get(donor_id)
                if entity == "IND" and row[7] and not donor_id:
                    name = person_case(f"{row[7]}, {row[8]} {row[9]} {row[11]}")
                    kind = "individual"
                elif entity == "ORG" and row[6] and not donor_id:
                    name = row[6].upper().replace(",", "")
                    kind = "organization"
                elif entity in ("PAC", "COM", "CCM", "PTY") and donor_id and row[6]:
                    name = tracked["name"] if tracked else row[6].upper()
                    kind = "tracked-committee" if tracked else "committee"
                else:
                    raise ValueError(f"Review Schedule A donor identity on {file}")
                if line == "SA12" and not donor_id:
                    raise ValueError(f"Missing transfer committee on {file}")
                # Keep Public First Action and Public First PAC distinct.
                # Never publish addresses. Use the reviewed address only for
                # the organization, alongside the entity type and legal name.
                compact = re.sub("[^A-Z0-9]", "", row[6].upper())
                action = compact in ("PUBLICFIRSTACTION", "PUBLICFIRSTACTIONINC")
                if any(compact == re.sub("[^A-Z0-9]", "", other["name"].upper()) and donor_id != oid
                       for oid, other in super_pacs.items() if other.get("name") and compact):
                    raise ValueError(f"Unverified committee identity on {file}")
                if action:
                    address = re.sub("[^A-Z0-9]", "", (row[12] + row[13]).upper())
                    if (kind != "organization" or not address.startswith("193018THSTNWSTEB2")
                            or row[15:17] != ["DC", "20009"] or category not in ("contribution", "in-kind")):
                        raise ValueError(f"Unverified Public First Action receipt on {file}")
                    name = "Public First Action"
                if action or donor_id == "C00930503":
                    public_first.append(dict(id=tx, donor=row[6].upper(), recipientId=cid, date=date,
                                             amount=amount / 100, file=int(file), amendment=cover[0][-1],
                                             donorCommittee=donor_id or None, line=line[2:], purpose=row[22].upper(),
                                             sourceUrl=documents[file]))
                counted["transfers" if tracked else "outside"] += amount
                key = cid, kind, donor_id or name
                item = grouped.setdefault(key, dict(
                    committeeId=cid, committee=pac["slug"], contributor=name, contributorId=donor_id or None,
                    fromEntity=tracked["slug"] if tracked else None, kind=kind, employer=None,
                    amount=0, count=0, last="", reports=[]))
                item["amount"] += amount
                item["count"] += 1
                if file not in item["reports"]:
                    item["reports"].append(file)
                if date >= item["last"]:
                    item["last"] = date
                    item["sourceUrl"] = documents[file]
                    if kind == "individual":
                        item["employer"] = row[23].title() or None
            if total != cents(cover[44]):
                raise ValueError(f"Schedule A disagrees with line 19 on {file}")
        if sum(counted.values()) != cents(pac["receipts"]):
            raise ValueError(f"Schedule A disagrees with the committee summary for {cid}")
        controls[cid] = dict(counted)
    receipts = []
    for item in grouped.values():
        if item["amount"] < 0:
            raise ValueError(f"Review negative net receipt for {item['committeeId']}")
        if item["amount"]:
            # The aggregate may span several reports. Keep the latest link
            # for existing clients and publish only report-level evidence.
            receipts.append({**item, "amount": item["amount"] / 100,
                             "sourceUrls": {n: documents[n] for n in item["reports"]}})
    return (sorted(receipts, key=lambda row: -row["amount"]),
            sorted(public_first, key=lambda row: row["date"], reverse=True), controls)


def build(sources, output):
    cycle = sources.cycle
    if sources.start > sources.cutoff:
        raise PendingCycle("The cycle has not begun")
    files = {}
    for name in download_list(cycle):
        if sources.offline and not (sources.cache / name).exists():
            raise PendingCycle(f"{name} is absent in the offline archive")
        try:
            files[name] = sources.bulk(name)
        except urllib.error.HTTPError as exc:
            if exc.code != 404:
                raise
            raise PendingCycle(f"{name} has not been published") from exc
    def bulk(stem):
        return rows(files[f"{stem}{cycle % 100:02}.zip"])

    entities = json.loads((ROOT / "data" / "entities.json").read_text())
    executives = json.loads((ROOT / "data" / "executives.json").read_text())

    fec_owner = {cid: e for e in entities for cid in e["fec"]}
    super_pacs = {cid: e for cid, e in fec_owner.items() if e["type"] == "super-pac"}
    corp_pacs = {cid: e for cid, e in fec_owner.items() if e["type"] != "super-pac"}
    # An individual's employer alias is not sufficient to attribute a gift
    # made in an organization's own name.
    organizations = [(e, re.compile(e["match"], re.I)) for e in entities if e.get("match")]
    companies = [(e, re.compile(e["employerMatch"], re.I))
                 for e in entities if e.get("employerMatch")]
    campaigns = authorized_campaigns(bulk("ccl"), cycle)
    employer_receipts = {}
    committee_ids = set(fec_owner)
    if len(fec_owner) != sum(len(e["fec"]) for e in entities):
        raise ValueError("Overlapping committee IDs")

    committees = {p[0]: {"name": p[1], "type": p[9], "party": p[10], "candidate": p[14]} for p in bulk("cm")}
    candidates = {
        p[0]: {"name": person_case(p[1]), "party": p[2], "state": p[4], "office": p[5], "district": p[6]}
        for p in bulk("cn")
    }
    lookup = candidate_index(bulk("cn"))
    company_pacs, transactions = campaign_pacs(bulk("pas2"), corp_pacs, candidates, campaigns, cycle)

    summary = {p[0]: committee_summary(p) for p in bulk("webk")}
    if not summary or not committees or not candidates or not campaigns:
        raise ValueError("Missing FEC reference data")
    if any(cid not in committees for cid in super_pacs):
        raise PendingCycle("Tracked super PAC absent from committee master")
    if any(not summary.get(cid, {}).get("through") for cid in super_pacs):
        raise PendingCycle("Awaiting first summary reports for all tracked super PACs")
    executive_patterns = [
        (x, re.compile(x["match"], re.I), re.compile(x["employerMatch"], re.I)) for x in executives
    ]
    employer_hint = re.compile("|".join(rx.pattern for _, rx in companies), re.I)
    exec_hint = re.compile("|".join(x["match"] for x in executives), re.I)

    exec_gifts = []
    employee = defaultdict(lambda: {"amount": 0.0, "count": 0, "toSuperPacs": 0.0, "toCandidates": 0.0, "toPartyOther": 0.0, "toOwnPac": 0.0})
    org_gifts = []
    seen = set()
    held_executives = 0
    for p in index_individuals(sources, entities, executives):
        key = (p[0], p[17], p[16])
        if p[16] and key in seen:
            raise ValueError(f"Duplicate FEC individual transaction {key}")
        seen.add(key)
        date = iso(p[13])
        if not date or not sources.start <= date <= min(sources.cutoff, sources.end):
            continue
        cid, image, kind, entity_type, name, employer, occupation = p[0], p[4], p[5], p[6], p[7], p[11], p[12]
        amount = number(p[14])
        memo = p[18] == "X"
        if entity_type in ("ORG", "CCM", "COM", "PAC") or entity_type == "":
            # A corporate PAC's own gifts are counted from its disbursements, not again here.
            own_pac = re.search(r"\bPAC\b|POLITICAL ACTION|SEPARATE SEGREGATED", name, re.I)
            if amount >= 5000 and not memo and not own_pac:
                owner = unique_match(organizations, name)
                if owner:
                    org_gifts.append(
                        {
                            "entity": owner["slug"],
                            "contributor": name,
                            "committeeId": cid,
                            "committeeName": committees.get(cid, {}).get("name", cid),
                            "committeeType": committees.get(cid, {}).get("type"),
                            "tracked": cid in committee_ids,
                            "file": p[17], "transactionId": p[16], "image": p[4],
                            "amount": amount,
                            "date": iso(p[13]),
                            "sourceUrl": filing_url(image),
                        }
                    )
            continue
        # Type 15E/24T memo lines and conduit totals repeat money already itemized elsewhere.
        if entity_type != "IND" or memo or kind in ("24T", "24I"):
            continue
        matched_executive_orgs = None
        if exec_hint.search(name):
            matched_executive_orgs = set()
            for person, name_rx, employer_rx in executive_patterns:
                if not name_rx.search(name):
                    continue
                if not executive_identity(person, name, employer, occupation, employer_rx):
                    held_executives += 1
                    continue
                if person["org"] not in matched_executive_orgs:
                    matched_executive_orgs.add(person["org"])
                    exec_gifts.append(
                        {
                            "person": person["slug"],
                            "committeeId": cid,
                            "committeeName": committees.get(cid, {}).get("name", cid),
                            "committeeType": committees.get(cid, {}).get("type"),
                            "candidateId": committees.get(cid, {}).get("candidate") or None,
                            "reportedEmployer": employer,
                            "file": p[17], "transactionId": p[16],
                            "amount": amount,
                            "date": iso(p[13]),
                            "sourceUrl": filing_url(image),
                        }
                    )
        if employer and employer_hint.search(employer.strip()):
            owner = unique_match(companies, employer.strip(), exact=True)
            if owner:
                if owner.get("employerMatch"):
                    add_employer_receipt(employer_receipts, campaigns, owner["slug"], p, cycle)
                info = committees.get(cid, {})
                item = employee[owner["slug"]]
                item["amount"] += amount
                item["count"] += 1
                if cid in owner["fec"]:
                    item["toOwnPac"] += amount
                elif info.get("type") in ("O", "U", "V", "W"):
                    item["toSuperPacs"] += amount
                elif info.get("type") in ("H", "S", "P"):
                    item["toCandidates"] += amount
                else:
                    item["toPartyOther"] += amount
                if matched_executive_orgs and owner["slug"] in matched_executive_orgs:
                    item["namedExecutives"] = item.get("namedExecutives", 0.0) + amount
    print("Selected FEC individual rows checked", len(seen))

    classified = classify_organizations(org_gifts, sources)
    write_json(sources.cache / "receipt-review.json", classified)
    org_gifts = [r for r in classified if r["classification"] in ("contribution", "in-kind")]
    covered = {k: v["sourceDate"] for k, v in sources.loaded.items()}
    result = {
        "retrievedAt": max(covered.values()), "bulkDates": covered,
        "cycle": cycle,
        "source": "https://www.fec.gov/data/browse-data/?tab=bulk-data",
        "superPacs": [
            {
                "committeeId": cid,
                "slug": e["slug"],
                "name": e["name"],
                "url": committee_url(cid, cycle),

                **summary.get(cid, {}),
            }
            for cid, e in super_pacs.items()
        ],
        "companyPacSummaries": [
            {"committeeId": cid, "entity": e["slug"], "name": committees.get(cid, {}).get("name", cid), "url": committee_url(cid, cycle), **summary.get(cid, {})}
            for cid, e in corp_pacs.items()
        ],

        "companyPacGifts": company_pacs,
        "orgGifts": sorted(org_gifts, key=lambda r: -r["amount"]),
        "executiveGifts": sorted(exec_gifts, key=lambda r: -r["amount"]),
        "employeeGifts": {k: {a: (round(b, 2) if isinstance(b, float) else b) for a, b in v.items()} for k, v in employee.items()},
        "employerCampaigns": [
            {**entry, "committeeName": committees[cid]["name"], "employers": sorted(entry["employers"])}
            for (_, cid), entry in sorted(employer_receipts.items())
            if entry["amount"] > 0 and cid in committees
        ],
    }

    paths = funding_paths(result, committees)
    evidence = [{k: r.get(k) for k in ("committeeId", "file", "transactionId", "line", "amountCents",
                                            "classification", "purpose", "sha256", "archive", "sourceUrl")}
                for r in classified]
    result.update(independentExpenditures=[], provisionalExpenditures=[],
                  receiptClassifications=dict(sorted(Counter(r["classification"] for r in classified).items())),
                  unverifiedExecutiveMatches=held_executives)
    finish_spending(sources, output, result, transactions, paths, candidates, lookup, files, summary, evidence)


def daily(sources, output):
    """Refresh statements and rapid spending, retaining weekly PAC and individual ledgers."""
    cycle = sources.cycle
    target = output if cycle == CYCLE else output / "elections" / str(cycle)
    if not (target / "fec.json").exists():
        raise PendingCycle("A complete weekly ingestion is required before a daily update")
    result = json.loads((target / "fec.json").read_text())
    network = json.loads((target / "financial-network.json").read_text())
    proof = json.loads((target / "fec-coverage.json").read_text())
    if (any(obj["cycle"] != cycle for obj in (result, network, proof))
            or proof["asOf"] > sources.cutoff or proof["receiptClassifications"] != result["receiptClassifications"]
            or {k: v["sourceDate"] for k, v in proof["inputs"].items()} != result["bulkDates"]):
        raise ValueError("Incompatible prior FEC transaction ledger")
    suffix = f"{cycle % 100:02}.zip"
    catalog = ("cm" + suffix, "cn" + suffix, "webk" + suffix, f"independent_expenditure_{cycle}.csv")
    static = {n: m for n, m in proof["inputs"].items() if n not in catalog}
    if set(static) | set(catalog) != set(download_list(cycle)):
        raise ValueError("Incomplete prior FEC source list")
    # Check retained inputs without downloading them. Their published dates and
    # hashes stay unchanged until the full weekly reconciliation succeeds.
    if not sources.offline:
        poll = {}
        for name, meta in static.items():
            with request(f"{BULK}{cycle}/{name}", method="HEAD") as response:
                tag = response.headers.get("ETag")
                poll[name] = dict(changed=not tag or meta["etag"] != tag, etag=tag,
                                  lastModified=response.headers.get("Last-Modified"))
        write_json(sources.cache / "weekly-inputs.json", dict(asOf=sources.cutoff, files=poll))
    files = {name: sources.bulk(name) for name in catalog}
    for name, info in sources.loaded.items():
        if info["sourceDate"] < result["bulkDates"][name]:
            raise ValueError(f"Refusing FEC date regression for {name}")
    retained = proof.get("transactionInputs") or {k: v for k, v in proof["inputs"].items()
                                                   if not (k.startswith("webk") or k.endswith(".csv"))}
    sources.loaded = {name: sources.loaded[name] if name in files else static[name] for name in download_list(cycle)}
    result["bulkDates"] = {k: v["sourceDate"] for k, v in sources.loaded.items()}
    result["retrievedAt"] = max(result["bulkDates"].values())
    ids = {p[0] for p in rows(files["cm" + suffix])}
    candidates = {
        p[0]: dict(name=person_case(p[1]), party=p[2], state=p[4], office=p[5], district=p[6])
        for p in rows(files["cn" + suffix])
    }
    lookup = candidate_index(rows(files["cn" + suffix]))
    summary = {p[0]: committee_summary(p) for p in rows(files["webk" + suffix])}
    if not candidates or not ids or not summary:
        raise ValueError("Missing daily FEC reference files")
    # The weekly builder includes configured company PACs even when a new
    # cycle has no master entry or activity for them yet. Retain only those
    # blank placeholders. Never exempt the tracked super PACs or prior checks.
    required = {p["committeeId"] for p in result["superPacs"]}
    required.update(p["pac"] for p in network["pacGifts"])
    fields = ("through", "receipts", "disbursements", "independentExpenditures", "cashOnHand")
    for pac in result["superPacs"] + result["companyPacSummaries"]:
        cid = pac["committeeId"]
        if (cid not in ids and cid not in required and pac.get("candidateNet") is None
                and not any(pac.get(k) or summary.get(cid, {}).get(k) for k in fields)):
            continue
        if cid not in ids or (summary.get(cid, {}).get("through") or "") < (pac.get("through") or ""):
            raise ValueError(f"Missing or regressing summary for {cid}")
        pac.update(summary.get(cid, {}))
    finish_spending(sources, output, result, network["pacGifts"], network["funding"], candidates, lookup,
                    files, summary, proof["receiptChecks"], retained)


def finish_spending(sources, output, result, transactions, paths, candidates, lookup, files, summary,
                    evidence, retained=None):
    cycle = sources.cycle
    super_pacs = {r["committeeId"]: r for r in result["superPacs"]}
    ids = set(super_pacs) | {p["committeeId"] for p in paths}
    reports, mode = load_periodic(sources, ids, DATA / "fec-sources.json")
    with files[f"independent_expenditure_{cycle}.csv"].open(encoding="latin-1") as handle:
        notices = [r for r in csv.DictReader(handle) if r["spe_id"] in ids]
    regular, provisional, coverage = reconcile(
        reports, notices, {cid: summary.get(cid, {}) for cid in ids}, sources.cutoff, iso)
    unresolved = {cid: coverage[cid]["gap"] for cid in sorted(super_pacs) if not coverage[cid]["reconciled"]}
    if unresolved:
        write_json(sources.cache / "unreconciled.json", coverage)
        if cycle > CYCLE and not (output / "elections" / str(cycle) / "fec.json").exists():
            raise PendingCycle("Awaiting verifiable regular filings for " + ", ".join(unresolved))
        raise ValueError(f"Unreconciled independent spending. Retaining previous release. {unresolved}")

    # Candidate rankings include positive pairs only. Committee-wide totals
    # also include negative adjustments, even if no positive gift remains.
    candidate_net = Counter()
    for gift in transactions:
        candidate_net[gift["pac"]] += cents(gift["amount"])
    for pac in result["companyPacSummaries"]:
        cid = pac["committeeId"]
        pac["candidateNet"] = candidate_net[cid] / 100 if cid in candidate_net else None
    documents = filing_documents(sources, coverage)
    receipts, public_first, receipt_checks = schedule_a_receipts(sources, super_pacs, coverage, documents)
    result.update(superPacReceipts=receipts, receiptsAsOf=sources.loaded[f"webk{cycle % 100:02}.zip"]["sourceDate"])
    paths = with_committee_transfers(result, paths)
    independent = independent_rows(regular, super_pacs, candidates, lookup, cycle)
    for row in independent:
        row["topFilingUrl"] = documents[max(row["reports"])]
    rapid = independent_rows(provisional, super_pacs, candidates, lookup, cycle)
    for pac in result["superPacs"]:
        cid = pac["committeeId"]
        itemized = sum(cents(row["amount"]) for row in independent if row["committeeId"] == cid)
        if itemized != cents(pac["independentExpenditures"]):
            raise ValueError(f"Candidate totals do not match reported spending for {cid}")
        pac.update(itemizedIndependentExpenditures=itemized / 100, reconciled=True,
                   provisionalIndependentExpenditures=sum(cents(row["amount"]) for row in rapid if row["committeeId"] == cid) / 100)
    result.update(independentExpenditures=independent, provisionalExpenditures=rapid)
    network = build_network(result, transactions, paths, lookup, iso, regular, coverage)
    proof = dict(cycle=cycle, asOf=sources.cutoff, inputs=sources.loaded, periodicSource=mode,
                 receiptChecks=evidence, superPacReceiptCents=receipt_checks, publicFirstReceipts=public_first,
                 committees=coverage, filingUrls=documents, receiptClassifications=result["receiptClassifications"],
                 unverifiedExecutiveMatches=result["unverifiedExecutiveMatches"], heldLinkedCommittees=network["held"])
    if retained:
        proof["transactionInputs"] = retained
    publish_cycle(output, result, network, proof)
    if mode == "OpenFEC reports":
        publish_report_index(sources.cache / "periodic.json", output / "fec-sources.json", cycle)
    print(f"{cycle} cycle: {len(regular)} Schedule E entries across {len(ids)} committees, "
          f"{len(network['held'])} held. {len(result['orgGifts'])} of {len(evidence)} organization receipts accepted.")


def publish_report_index(cached, target, cycle):
    """Retain verified report pointers for a cold runner if key access later lapses."""
    entries = json.loads(cached.read_bytes())
    if not entries or len({r["file"] for r in entries}) != len(entries):
        raise ValueError("Missing or duplicate OpenFEC report pointers")
    shape = {"archive": r"[0-9]{8}", "file": r"[0-9]+", "committee": r"C[0-9]{8}", "sha256": r"[0-9a-f]{64}"}
    if any(set(row) != set(shape) or not all(re.fullmatch(rule, row[k]) for k, rule in shape.items())
           for row in entries):
        raise ValueError("Unexpected OpenFEC report pointer")
    prior = target if target.exists() else DATA / "fec-sources.json"
    index = json.loads(prior.read_bytes())
    index[str(cycle)] = sorted(entries, key=lambda r: int(r["file"]))
    write_json(target, index)


def publish_cycle(output, result, network, proof):
    """Keep the historical site cycle intact. Money can select each fully reconciled newer cycle."""
    cycle = result["cycle"]
    target = output if cycle == CYCLE else output / "elections" / str(cycle)
    # Nonprofit PAC checks and LD-203 links refresh weekly. This subset comes
    # from the same daily filings as the money page and must agree immediately.
    election = target / "nonprofit-election.json"
    if election.exists() and "publicFirstReceipts" in proof:
        prior = json.loads(election.read_text())
        if prior["cycle"] != cycle or (prior["receipts"] and not proof["publicFirstReceipts"]):
            raise ValueError("Check Public First receipt coverage before replacing it")
        write_json(election, {**prior, "receipts": proof["publicFirstReceipts"]})
    write_json(target / "fec-coverage.json", proof)
    write_json(target / "financial-network.json", network, indent=None)
    write_json(target / "fec.json", result, indent=None)
    index = output / "fec-cycles.json"
    if cycle != CYCLE:
        others = json.loads(index.read_text()) if index.exists() else {}
        others[str(cycle)] = result
        write_json(index, others, indent=None)
    elif not index.exists():
        write_json(index, {})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cycle", type=int, default=CYCLE)
    parser.add_argument("--cache", type=Path, default=CACHE)
    parser.add_argument("--output-dir", type=Path, default=DATA)
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--allow-pending", action="store_true", help="Keep the previous cycle live until new files exist")
    actions = parser.add_mutually_exclusive_group()
    actions.add_argument("--daily", action="store_true", help="Refresh spending and summaries, retaining the dated weekly contributions ledger")
    actions.add_argument("--check-only", action="store_true")
    actions.add_argument("--discovery-only", action="store_true")
    args = parser.parse_args()
    sources = Sources(args.cache, args.cycle, args.offline)
    if args.discovery_only or args.check_only:
        if __package__:
            from .fec_discovery import discover, check
        else:
            from fec_discovery import discover, check
        if args.discovery_only:
            discover(sources, args.output_dir, rows)
        else:
            check(sources)
    else:
        pending = args.output_dir / "fec-pending.json"
        status = json.loads(pending.read_text()) if pending.exists() else {}
        try:
            (daily if args.daily else build)(sources, args.output_dir)
        except PendingCycle as exc:
            if not args.allow_pending or args.cycle <= CYCLE:
                raise
            status[str(args.cycle)] = dict(asOf=sources.cutoff, reason=str(exc))
            write_json(pending, status)
            print(f"Pending {args.cycle} cycle: {exc}")
        else:
            if status.pop(str(args.cycle), None):
                write_json(pending, status)


if __name__ == "__main__":
    main()

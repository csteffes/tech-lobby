"""Build data/fec.json and data/financial-network.json for the 2025-2026 cycle.

The FEC bulk files supply separate categories.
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

import csv
import io
import json
import os
import re
import urllib.request
import zipfile
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

if __package__:
    from .financial_network import build_network, candidate_index, expenditure_candidate
else:
    from financial_network import build_network, candidate_index, expenditure_candidate

ROOT = Path(__file__).resolve().parents[1]
CACHE = Path(os.environ.get("FEC_CACHE", ROOT / ".cache" / "fec"))
BASE = "https://www.fec.gov/files/bulk-downloads/2026/"
FILES = ["cm26.zip", "cn26.zip", "ccl26.zip", "webk26.zip", "pas226.zip", "oth26.zip", "indiv26.zip", "independent_expenditure_2026.csv"]
OUT = ROOT / "data" / "fec.json"

# A contribution row is superseded when the same transaction is reported again in an amendment.
EARMARK_MEMO = re.compile(r"earmark", re.I)


def download(files=FILES) -> None:
    CACHE.mkdir(parents=True, exist_ok=True)
    for name in files:
        target = CACHE / name
        if target.exists() and not os.environ.get("FEC_REFRESH"):
            continue
        print("downloading", name)
        urllib.request.urlretrieve(BASE + name, target)


def rows(archive: str, member_hint: str | None = None):
    with zipfile.ZipFile(CACHE / archive) as zf:
        names = [n for n in zf.namelist() if "/" not in n]
        name = next((n for n in names if member_hint and member_hint in n), names[0])
        with zf.open(name) as raw:
            for line in io.TextIOWrapper(raw, encoding="latin-1", newline="\n"):
                yield line.rstrip("\r\n").split("|")


def number(value: str | None) -> float:
    try:
        return float(value or 0)
    except ValueError:
        return 0.0


def iso(value: str) -> str | None:
    """FEC bulk dates are MMDDYYYY, DD-MON-YY or MM/DD/YYYY."""
    for fmt in ("%m%d%Y", "%d-%b-%y", "%m/%d/%Y"):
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


def committee_url(cid: str) -> str:
    return f"https://www.fec.gov/data/committee/{cid}/?cycle=2026"


def authorized_campaigns(links):
    """Use only principal/authorized House and Senate committees with one candidate."""
    ids = defaultdict(set)
    for candidate, _, cycle, committee, office, designation, *_ in links:
        if (cycle == "2026" and office in ("H", "S") and candidate.startswith(office)
                and designation in ("A", "P")):
            ids[committee].add(candidate)
    return {cid: next(iter(candidates)) for cid, candidates in ids.items() if len(candidates) == 1}


def add_employer_receipt(receipts, campaigns, company, fields):
    # Receipt side only. Exclude memos, conduit disbursements and joint fundraisers.
    cid = fields[0]
    if (cid not in campaigns or fields[5] not in ("15", "15E")
            or fields[6] != "IND" or fields[18] == "X"):
        return
    day = iso(fields[13])
    if not day or not "2025-01-01" <= day <= "2026-12-31":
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


def campaign_pacs(records, corp_pacs, candidates, campaigns):
    """Resolve obsolete IDs via a unique authorized campaign, never a name match."""
    transactions = []
    pac_gifts = defaultdict(lambda: {"amount": 0.0, "count": 0, "last": None})
    for p in records:
        if p[0] in corp_pacs and p[5] == "24K" and p[19] != "X":
            # A valid historical House ID must survive a subsequent Senate run.
            candidate = p[16] if p[16] in candidates else campaigns.get(p[15])
            if p[16] and candidate and p[16][0] != candidate[0]:
                continue
            if candidate not in candidates or candidates[candidate]["office"] not in ("H", "S"):
                continue
            item = pac_gifts[(p[0], candidate)]
            transactions.append(dict(pac=p[0], candidate=candidate, recipient=p[15],
                                     reported=p[16], election=p[3], date=iso(p[13]),
                                     amount=number(p[14]), image=p[4]))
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
                "sourceUrl": f"https://www.fec.gov/data/disbursements/?committee_id={cid}&two_year_transaction_period=2026&recipient_name={known['name'].split()[-1]}",
            }
        )
    company_pacs.sort(key=lambda r: -r["amount"])
    return company_pacs, transactions


def main(network_only=False) -> None:
    download([name for name in FILES if name not in ("indiv26.zip", "oth26.zip", "webk26.zip")]
             if network_only else FILES)
    entities = json.loads((ROOT / "data" / "entities.json").read_text())
    executives = json.loads((ROOT / "data" / "executives.json").read_text())

    fec_owner = {cid: e for e in entities for cid in e["fec"]}
    super_pacs = {cid: e for cid, e in fec_owner.items() if e["type"] == "super-pac"}
    corp_pacs = {cid: e for cid, e in fec_owner.items() if e["type"] != "super-pac"}
    # An individual's employer alias is not sufficient to attribute a gift
    # made in an organization's own name.
    organizations = [(e, re.compile(e["match"], re.I)) for e in entities if e.get("match")]
    companies = [(e, re.compile(e.get("employerMatch") or e["match"], re.I))
                 for e in entities if e.get("employerMatch") or e.get("match")]
    campaigns = authorized_campaigns(rows("ccl26.zip"))
    employer_receipts = {}
    committee_ids = set(fec_owner)

    committees = {p[0]: {"name": p[1], "type": p[9], "party": p[10], "candidate": p[14]} for p in rows("cm26.zip")}
    candidates = {
        p[0]: {"name": person_case(p[1]), "party": p[2], "state": p[4], "office": p[5], "district": p[6]}
        for p in rows("cn26.zip")
    }
    lookup = candidate_index(rows("cn26.zip"))
    company_pacs, transactions = campaign_pacs(rows("pas226.zip"), corp_pacs, candidates, campaigns)
    if network_only:
        result = json.loads(OUT.read_text())
        result["companyPacGifts"] = company_pacs
        write_data(result, transactions, committees, lookup)
        return
    summary = {}
    for p in rows("webk26.zip"):
        if p[0] in super_pacs or p[0] in corp_pacs:
            summary[p[0]] = committee_summary(p)

    # Independent expenditures, tracked super PACs only
    with (CACHE / "independent_expenditure_2026.csv").open(encoding="latin-1") as handle:
        ie_rows = [r for r in csv.DictReader(handle) if r["spe_id"] in super_pacs]
    # An amendment replaces the filing it names, and everything that filing named before it.
    superseded = {r["prev_file_num"] for r in ie_rows if r["prev_file_num"]}
    expenditures = defaultdict(lambda: {"amount": 0.0, "count": 0, "first": None, "last": None, "images": []})
    for r in ie_rows:
        if r["file_num"] in superseded:
            continue
        cand_id = expenditure_candidate(r, lookup)
        amount = number(r["exp_amo"])
        item = expenditures[(r["spe_id"], cand_id, r["sup_opp"])]
        item["amount"] += amount
        item["count"] += 1
        date = iso(r["dissem_dt"]) or iso(r["exp_date"])
        if date:
            item["first"] = min(filter(None, [item["first"], date]))
            item["last"] = max(filter(None, [item["last"], date]))
        item["name"] = person_case(r["cand_name"])
        item["party"] = r["cand_pty_aff"].title()
        item["seat"] = (r["can_office_state"], r["can_office_dis"], r["can_office"])
        item["images"].append((amount, r["image_num"]))

    independent = []
    for (cid, cand, side), item in expenditures.items():
        if item["amount"] <= 0:
            continue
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
                "amount": round(item["amount"], 2),
                "count": item["count"],
                "first": item["first"],
                "last": item["last"],
                "sourceUrl": f"https://www.fec.gov/data/independent-expenditures/?committee_id={cid}&cycle=2026"
                + (f"&candidate_id={cand}" if cand else ""),
                "topFilingUrl": filing_url(max(item["images"])[1]),
            }
        )
    independent.sort(key=lambda r: -r["amount"])

    # Money into the tracked super PACs from other committees
    transfers = defaultdict(lambda: {"amount": 0.0, "count": 0, "last": None})
    for p in rows("oth26.zip"):
        # receipt side only (transaction types 10-19), so a transfer is not read twice
        if p[0] in super_pacs and p[5][:1] == "1" and p[18] != "X":
            item = transfers[(p[0], p[15] or p[7])]
            item["amount"] += number(p[14])
            item["count"] += 1
            item["name"] = p[7]
            item["last"] = max(filter(None, [item["last"], iso(p[13])]), default=None)

    executive_patterns = [
        (x, re.compile(x["match"], re.I), re.compile(x["employerMatch"], re.I)) for x in executives
    ]
    employer_hint = re.compile("|".join(rx.pattern for _, rx in companies), re.I)
    exec_hint = re.compile("|".join(x["match"] for x in executives), re.I)

    super_receipts = []
    exec_gifts = []
    employee = defaultdict(lambda: {"amount": 0.0, "count": 0, "toSuperPacs": 0.0, "toCandidates": 0.0, "toPartyOther": 0.0, "toOwnPac": 0.0})
    org_gifts = []
    seen = 0
    for p in rows("indiv26.zip", "itcont"):
        seen += 1
        cid, form, image, kind, entity_type, name, employer, occupation = p[0], p[3], p[4], p[5], p[6], p[7], p[11], p[12]
        amount = number(p[14])
        memo = p[18] == "X"
        if cid in super_pacs and not memo:
            super_receipts.append(
                {
                    "committeeId": cid,
                    "committee": super_pacs[cid]["slug"],
                    "contributor": name,
                    "contributorId": p[15],
                    "entityType": entity_type,
                    "employer": employer,
                    "occupation": occupation,
                    "amount": amount,
                    "date": iso(p[13]),
                    "sourceUrl": filing_url(image),
                }
            )
        if entity_type in ("ORG", "CCM", "COM", "PAC") or entity_type == "":
            # A corporate PAC's own gifts are counted from its disbursements, not again here.
            own_pac = re.search(r"\bPAC\b|POLITICAL ACTION|SEPARATE SEGREGATED", name, re.I)
            if amount >= 5000 and not memo and not own_pac:
                owner = next((e for e, rx in organizations if rx.search(name)), None)
                if owner:
                    org_gifts.append(
                        {
                            "entity": owner["slug"],
                            "contributor": name,
                            "committeeId": cid,
                            "committeeName": committees.get(cid, {}).get("name", cid),
                            "committeeType": committees.get(cid, {}).get("type"),
                            "tracked": cid in committee_ids,
                            "amount": amount,
                            "date": iso(p[13]),
                            "sourceUrl": filing_url(image),
                        }
                    )
            continue
        # Type 15E/24T memo lines and conduit totals repeat money already itemized elsewhere.
        if memo or kind in ("24T", "24I"):
            continue
        matched_executive_orgs = None
        if exec_hint.search(name):
            matched_executive_orgs = set()
            for person, name_rx, employer_rx in executive_patterns:
                if name_rx.search(name) and employer_rx.search(f"{employer} {occupation}"):
                    matched_executive_orgs.add(person["org"])
                    exec_gifts.append(
                        {
                            "person": person["slug"],
                            "committeeId": cid,
                            "committeeName": committees.get(cid, {}).get("name", cid),
                            "committeeType": committees.get(cid, {}).get("type"),
                            "candidateId": committees.get(cid, {}).get("candidate") or None,
                            "reportedEmployer": employer,
                            "amount": amount,
                            "date": iso(p[13]),
                            "sourceUrl": filing_url(image),
                        }
                    )
        if employer and employer_hint.search(employer.strip()):
            owner = next((e for e, rx in companies if rx.search(employer.strip())), None)
            if owner:
                if owner.get("employerMatch"):
                    add_employer_receipt(employer_receipts, campaigns, owner["slug"], p)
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
    print("individual rows read", seen)

    merged = defaultdict(lambda: {"amount": 0.0, "count": 0, "last": None, "best": 0.0})
    itemized_transfers = defaultdict(lambda: {"amount": 0.0, "count": 0, "last": None})
    for r in super_receipts:
        # Some committee receipts also appear on the itemized contribution file.
        # Prefer the committee report if it covers the same sender/recipient pair.
        pair = (r["committeeId"], r["contributorId"])
        if pair[1] in super_pacs:
            if pair not in transfers:
                item = itemized_transfers[pair]
                item["name"] = super_pacs[pair[1]]["name"]
                item["amount"] += r["amount"]
                item["count"] += 1
                item["last"] = max(filter(None, [item["last"], r["date"]]), default=None)
            continue
        item = merged[(r["committeeId"], r["contributor"])]
        item["amount"] += r["amount"]
        item["count"] += 1
        item["last"] = max(filter(None, [item["last"], r["date"]]), default=None)
        item.update({k: r[k] for k in ("committee", "entityType", "employer", "occupation")})
        if r["amount"] >= item["best"]:
            item["best"], item["sourceUrl"] = r["amount"], r["sourceUrl"]
    receipts = [
        {
            "committeeId": cid,
            "committee": item["committee"],
            "contributor": name if item["entityType"] != "IND" else person_case(name),
            "kind": "individual" if item["entityType"] == "IND" else "organization",
            "employer": item["employer"].title() if item["entityType"] == "IND" and item["employer"] else None,
            "amount": round(item["amount"], 2),
            "count": item["count"],
            "last": item["last"],
            "sourceUrl": item["sourceUrl"],
        }
        for (cid, name), item in merged.items()
        if item["amount"] > 0
    ]
    transfers.update(itemized_transfers)
    receipts += [
        {
            "committeeId": cid,
            "committee": super_pacs[cid]["slug"],
            "contributor": super_pacs[source]["name"] if source in super_pacs else item["name"],
            "contributorId": source if source in committees else None,
            "kind": "tracked-committee" if source in super_pacs else "committee",
            "fromEntity": super_pacs[source]["slug"] if source in super_pacs else None,
            "employer": None,
            "amount": round(item["amount"], 2),
            "count": item["count"],
            "last": item["last"],
            "sourceUrl": f"https://www.fec.gov/data/receipts/?committee_id={cid}&two_year_transaction_period=2026" + (f"&contributor_id={source}" if source in committees else ""),
        }
        for (cid, source), item in transfers.items()
        if item["amount"] > 0
    ]
    # Schedule A confirmed these two pairs (6 + 5 receipts). A missing ID on
    # the old bulk extract cannot be resolved by the contributor name alone.
    reviewed = {("C00923417", "202601309794859767"): (6, 24500000),
                ("C00916692", "202601309794868430"): (5, 22500000)}
    for row in receipts:
        pair = (row["committeeId"], row["sourceUrl"].split("?")[-1])
        if row["contributor"] == "LEADING THE FUTURE" and pair in reviewed:
            if reviewed[pair] != (row["count"], row["amount"]):
                raise ValueError("Reconcile changed Leading the Future receipts with FEC Schedule A")
            row.update(kind="tracked-committee", contributorId="C00916114", fromEntity="leading-the-future",
                       contributor="Leading the Future", sourceUrl=f"https://www.fec.gov/data/receipts/?committee_id={pair[0]}&two_year_transaction_period=2026&contributor_id=C00916114")
    receipts.sort(key=lambda r: -r["amount"])

    result = {
        "retrievedAt": datetime.fromtimestamp((CACHE / "indiv26.zip").stat().st_mtime, timezone.utc).date().isoformat(),
        "cycle": 2026,
        "source": "https://www.fec.gov/data/browse-data/?tab=bulk-data",
        "superPacs": [
            {
                "committeeId": cid,
                "slug": e["slug"],
                "name": e["name"],
                "url": committee_url(cid),
                "itemizedIndependentExpenditures": round(sum(r["amount"] for r in independent if r["committeeId"] == cid), 2),
                **summary.get(cid, {}),
            }
            for cid, e in super_pacs.items()
        ],
        "companyPacSummaries": [
            {"committeeId": cid, "entity": e["slug"], "name": committees.get(cid, {}).get("name", cid), "url": committee_url(cid), **summary.get(cid, {})}
            for cid, e in corp_pacs.items()
        ],
        "independentExpenditures": independent,
        "superPacReceipts": receipts,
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
    write_data(result, transactions, committees, lookup)


def write_data(result, transactions, committees, lookup):
    network = build_network(CACHE, result, transactions, committees, lookup, iso)
    (ROOT / "data" / "financial-network.json").write_text(json.dumps(network, ensure_ascii=False, indent=0))
    OUT.write_text(json.dumps(result, ensure_ascii=False, indent=0))
    print("wrote", OUT, {k: len(v) for k, v in result.items() if isinstance(v, (list, dict))})


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--network-only", action="store_true",
                        help="Rebuild PAC gifts and financial networks with existing individual receipts")
    main(parser.parse_args().network_only)

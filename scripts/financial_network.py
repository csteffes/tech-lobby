"""Company-linked independent spending, separate from the AI committee universe."""
import json
import re
from collections import defaultdict
from decimal import Decimal
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "data"
# Only reviewed corporate receipts. An organization name alone can match a
# vendor credit, ad revenue or refund. Use the actual filing as evidence.
ORG_RECEIPTS = {("amd", "C00892471"), ("google", "C00685719"), ("amazon", "C00685719")}


def funding_paths(fec, committees):
    companies = {e["slug"]: e for e in json.loads((DATA / "entities.json").read_text())
                 if e["type"] == "company"}
    people = {e["slug"]: e for e in json.loads((DATA / "executives.json").read_text())}
    # One example receipt per donor and committee, never a net funding total.
    examples = {}
    for gift in fec["executiveGifts"] + fec["orgGifts"]:
        cid = gift["committeeId"]
        if (gift["committeeType"] not in ("O", "U", "V", "W") or cid == "C00694323"
                or gift["amount"] <= 0 or not gift["date"]):
            continue
        if "person" in gift:
            officer = people[gift["person"]]
            slug = officer["org"]
            company = companies.get(slug)
            if not company or not company.get("match") or not re.search(
                    company["match"], gift["reportedEmployer"].strip(), re.I):
                continue
            donor = officer["name"]
        else:
            slug = gift["entity"]
            if (slug, cid) not in ORG_RECEIPTS:
                continue
            donor = gift["contributor"]
        key = (slug, donor, cid)
        if key not in examples or examples[key]["amount"] < gift["amount"]:
            examples[key] = dict(company=slug, donor=donor, committeeId=cid, name=committees[cid]["name"],
                                 amount=gift["amount"], date=gift["date"], source=gift["sourceUrl"])

    transfers = {}
    # Texas PAC's receipts from SLF, filings 2025770 and 2025952.
    if fec["cycle"] == 2026:
        transfers["C00571703", "C00960211"] = (
            "https://www.fec.gov/data/receipts/?committee_id=C00960211&contributor_id=C00571703&two_year_transaction_period=2026")
    paths = list(examples.values())
    for (source, recipient), url in transfers.items():
        for row in examples.values():
            if row["committeeId"] == source:
                paths.append({**row, "via": row["name"], "transfer": url,
                              "committeeId": recipient, "name": committees[recipient]["name"]})
    return paths


def with_committee_transfers(fec, paths):
    """Rebuild the reviewed links from current filings, including removed amendments."""
    tracked = {row["committeeId"]: row for row in fec["superPacs"]}
    result = [row for row in paths if not (row.get("via") and row["committeeId"] in tracked)]
    direct = [row for row in paths if not row.get("via")]
    for transfer in fec["superPacReceipts"]:
        source, recipient = transfer.get("contributorId"), transfer["committeeId"]
        if (transfer["kind"] != "tracked-committee" or transfer["amount"] <= 0
                or source not in ("C00916114", "C00930503")):
            continue
        for row in direct:
            if row["committeeId"] == source:
                result.append({**row, "via": row["name"], "transfer": transfer["sourceUrl"],
                               "transferUrls": transfer["sourceUrls"],
                               "committeeId": recipient, "name": tracked[recipient]["name"].upper()})
    return result


def candidate_key(name, state, office, district):
    # Retain all given names, initials and suffixes. No surname-only matches.
    return (re.sub(r"[^A-Z0-9]", "", name.upper()), state, office, district.zfill(2))


def candidate_index(master):
    lookup = defaultdict(set)
    for p in master:
        if p[5] in ("H", "S") and "," in p[1] and p[1].split(",")[1].strip():
            lookup[candidate_key(p[1], p[4], p[5], p[6])].add(p[0])
    return {k: next(iter(v)) for k, v in lookup.items() if len(v) == 1}


def expenditure_candidate(row, lookup):
    return row["cand_id"] or lookup.get(candidate_key(
        row["cand_name"], row["can_office_state"], row["can_office"], row["can_office_dis"]), "")


def spending(rows, lookup, iso, cycle=2026):
    if __package__:
        from .fec_schedule import effective_notices
    else:
        from fec_schedule import effective_notices
    rows = effective_notices(rows)
    groups = defaultdict(list)
    for row in rows:
        if row["sup_opp"] not in ("S", "O"):
            continue
        candidate = expenditure_candidate(row, lookup)
        day = iso(row["dissem_dt"]) or iso(row["exp_date"])
        if candidate.startswith(("H", "S")) and day and f"{cycle - 1}-01-01" <= day <= f"{cycle}-12-31":
            groups[row["spe_id"], candidate, row["sup_opp"]].append(
                (Decimal(row["exp_amo"] or 0), day, row["image_num"], not row["cand_id"], row["file_num"]))
    for (committee, candidate, side), entries in sorted(groups.items()):
        total = sum(r[0] for r in entries)
        if total > 0:
            dates = [r[1] for r in entries]
            yield dict(committeeId=committee, candidate=candidate, side=side, amount=float(total),
                       count=len(entries), first=min(dates), last=max(dates), image=max(entries)[2],
                       matched=sum(r[3] for r in entries), file=max(entries)[4], reports=sorted({r[4] for r in entries}))


def build_network(fec, transactions, paths, lookup, iso, regular, coverage):
    linked = {p["committeeId"] for p in paths}
    rows = [r for r in regular if r["spe_id"] in linked]
    return dict(cycle=fec["cycle"], pacGifts=transactions, funding=paths,
                spending=list(spending(rows, lookup, iso, fec["cycle"])),
                held=sorted(cid for cid in linked if not coverage[cid]["reconciled"]))

"""Review the 2025–26 campaign records in the nonprofit pilot.

Run with an empty local cache, e.g. python3 scripts/build_nonprofit_election.py
--cache /tmp/election-review --output /tmp/election-review.json. Compare the
candidate snapshot with data/nonprofit-election.json before replacing it.
The campaign-side ledger is FEC 24K. LD-203s add sources, never payments.
"""
from __future__ import annotations

import argparse
import json
import re
import time
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path

import ingest_fec as fec

# FEC committee ID, LD registrant ID, profile slug, alternate PAC names on LD-203.
PACS = {
    "C00216127": (36105, "dentons-us-llp", ["Dentons PAC"]),
    "C00615690": (297294, "bose-public-affairs-group", []),
    "C00893883": (401108415, "americans-for-responsible-innovation", []),
}
RECIPIENTS = ("C00928374", "C00928390", "C00930503")
LDA = "https://lda.gov/api/v1/contributions/"
FEC = "https://api.open.fec.gov/v1/schedules/schedule_a/"
START, END = "2025-01-01", "2026-12-31"


def normalize(value: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", value.upper())


def load(cache: Path, name: str, url: str):
    path = cache / name
    if not path.exists():
        if url.startswith(LDA):
            time.sleep(4.2)
        with urllib.request.urlopen(url, timeout=90) as response:
            data = response.read()
        path.write_bytes(data)
    return json.loads(path.read_bytes())


def disclosure_sources(cache, registrant, names):
    # Only organization reports identify a registrant PAC. The API also
    # returns reports from lobbyists employed at the same firm.
    history = defaultdict(list)
    for year in [2025, 2026]:
        url = f"{LDA}?registrant_id={registrant}&filing_year={year}&page_size=100"
        page = 1
        while url:
            data = load(cache, f"{registrant}-{year}{'' if page == 1 else '-' + str(page)}.json", url)
            for report in data["results"]:
                if report["registrant"]["id"] == registrant and report["filer_type"] == "organization":
                    history[(report["filing_year"], report["filing_period"])].append(report)
            url = data["next"]
            page += 1
    reports, matches = [], defaultdict(list)
    for (year, period), versions in sorted(history.items()):
        versions.sort(key=lambda r: r["dt_posted"])
        report = versions[-1]
        if not names:
            if report["pacs"] or report["contribution_items"] or not report["no_contributions"]:
                raise ValueError(f"Check new activity on report {report['filing_uuid']}")
        elif not any(normalize(p) in names for p in report["pacs"]):
            raise ValueError(f"Verify PAC on report {report['filing_uuid']}")
        reports.append({
            "id": report["filing_uuid"], "year": year, "period": period,
            "posted": report["dt_posted"][:10],
            "replaces": [r["filing_uuid"] for r in versions[:-1]],
        })
        for item in report["contribution_items"]:
            if item["contribution_type"] != "feca" or normalize(item["contributor_name"]) not in names:
                continue
            key = item["date"], Decimal(item["amount"]), normalize(item["payee_name"])
            matches[key].append(report["filing_uuid"])
    return reports, matches


def campaign_gifts(rows, committees, candidates, matches):
    gifts = {}
    for row in rows:
        if row[5] != "24K" or row[19] == "X":
            continue
        date = fec.iso(row[13])
        if not date or not START <= date <= END:
            raise ValueError("Unexpected filing period")
        committee_id, candidate_id = row[15:17]
        recipient, candidate = committees[committee_id], candidates[candidate_id]
        # Bose names Bradley Schneider as honoree, while the FEC maps the
        # similarly named payee to a different candidate in Florida. Withhold
        # both entries, as well as discrepancies between the two FEC ID fields.
        ambiguous = row[0] == "C00615690" and normalize(row[7]) == "SCHNEIDERFORCONGRESS"
        if ambiguous or recipient[14] != candidate_id:
            print("Hold for review", row[0], row[17], committee_id, candidate_id)
            continue
        key = (date, Decimal(row[14]), normalize(row[7]))
        gift = {
            "id": row[17], "file": row[18], "image": row[4], "election": row[3],
            "date": date, "amount": int(row[14]),
            "recipientId": committee_id, "recipient": row[7],
            "candidateId": candidate_id, "candidate": fec.person_case(candidate[1]),
            "party": candidate[2], "ld": matches[key][0] if len(matches[key]) == 1 else None,
        }
        if not row[17] or row[17] in gifts:
            raise ValueError("Check FEC transaction ID or superseded amendment")
        gifts[row[17]] = gift
    return sorted(gifts.values(), key=lambda gift: (gift["date"], gift["id"]), reverse=True)


def public_first(cache, committees):
    # Match the filer address on the committee master to the contribution.
    # Keep PUBLIC FIRST (C00930503) separate and hold ambiguous names out of totals.
    identity = committees["C30003586"]
    assert identity[1] == "PUBLIC FIRST ACTION INC."
    assert identity[3].startswith("1930 18TH ST NW") and identity[7] == "20009"
    receipts = {}
    for recipient in RECIPIENTS:
        url = f"{FEC}?api_key=DEMO_KEY&committee_id={recipient}&per_page=100&sort=-contribution_receipt_amount&two_year_transaction_period=2026"
        data = load(cache, f"{recipient}.json", url)
        if data["pagination"]["count"] != len(data["results"]):
            raise ValueError("Retrieve remaining FEC pages before publishing")
        for row in data["results"]:
            if row["committee_id"] != recipient or row["memoed_subtotal"]:
                continue
            donor = row["contributor_name"]
            tracked = row["contributor_id"] == "C00930503"
            if not tracked and normalize(donor) not in {"PUBLICFIRSTACTION", "PUBLICFIRSTACTIONINC"}:
                continue
            address = normalize(row["contributor_street_1"] + (row["contributor_street_2"] or ""))
            if tracked:
                if row["entity_type"] != "PAC" or donor != "PUBLIC FIRST":
                    raise ValueError(f"Check committee transfer {row['image_number']}")
            elif (row["entity_type"] != "ORG" or row["contributor_id"] or row["contributor_zip"] != identity[7]
                    or not address.startswith("193018THSTNWSTEB2") or row["contributor_state"] != "DC"):
                raise ValueError(f"Verify contributor on {row['image_number']}")
            key = (recipient, row["transaction_id"])
            if key in receipts or not key[1]:
                raise ValueError("Review receipt amendments before inclusion")
            date = row["contribution_receipt_date"][:10]
            if not START <= date <= END:
                raise ValueError("Receipt outside pilot cycle")
            receipts[key] = {
                "id": key[1], "donor": donor, "recipientId": recipient,
                "date": date, "amount": row["contribution_receipt_amount"],
                "file": row["file_number"], "image": row["image_number"],
                "amendment": row["amendment_indicator"], "donorCommittee": row["contributor_id"],
                "line": row["line_number"], "purpose": row["receipt_type_full"],
            }
    return sorted(receipts.values(), key=lambda row: row["date"], reverse=True)


def electioneering(cache):
    # Electioneering communications identify candidates without a support or
    # opposition flag. The same disbursement can have multiple candidate rows.
    url = "https://api.open.fec.gov/v1/electioneering/?api_key=DEMO_KEY&committee_id=C30003586&per_page=100"
    data = load(cache, "direct-ec.json", url)
    if data["pagination"]["count"] != len(data["results"]):
        raise ValueError("Review additional electioneering report pages")
    communications = []
    for row in data["results"]:
        if not START <= row["public_distribution_date"] <= END:
            continue
        if (row["committee_id"] != "C30003586" or row["number_of_candidates"] != 1
                or row["amendment_indicator"] != "N" or row["file_number"] != 1952561):
            raise ValueError("Review new electioneering communications and amendments")
        communications.append({
            "filerId": row["committee_id"], "file": row["file_number"],
            "image": row["sb_image_num"], "candidateId": row["candidate_id"],
            "candidate": fec.person_case(row["candidate_name"]),
            "payee": row["payee_name"], "purpose": row["purpose_description"],
            "amount": row["disbursement_amount"], "paid": row["disbursement_date"],
            "distributed": row["public_distribution_date"],
        })
    if len(communications) != 1:
        raise ValueError("Check electioneering filing identity and coverage")
    return communications


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    fec.CACHE = args.cache
    for name in ["cm26.zip", "cn26.zip", "pas226.zip"]:
        if not (args.cache / name).exists():
            urllib.request.urlretrieve(fec.BASE + name, args.cache / name)
    committees = {r[0]: r for r in fec.rows("cm26.zip")}
    candidates = {r[0]: r for r in fec.rows("cn26.zip")}
    selected = defaultdict(list)
    for row in fec.rows("pas226.zip"):
        if row[0] in PACS:
            selected[row[0]].append(row)
    pacs = []
    for committee, (registrant, slug, aliases) in PACS.items():
        name = committees[committee][1]
        reports, matches = disclosure_sources(args.cache, registrant, {normalize(n) for n in [name, *aliases]})
        pacs.append({
            "slug": slug, "committeeId": committee, "name": name,
            "registrant": registrant, "reports": reports,
            "gifts": campaign_gifts(selected[committee], committees, candidates, matches),
        })
    output = {
        "reviewed": datetime.now(timezone.utc).date().isoformat(),
        "pacs": pacs, "receipts": public_first(args.cache, committees),
        "publicKnowledge": disclosure_sources(args.cache, 315012, set())[0],
        "communications": electioneering(args.cache),
    }
    # Never replace the source snapshot or a previous review automatically.
    with args.output.open("x") as target:
        json.dump(output, target, indent=2)
        target.write("\n")


if __name__ == "__main__":
    main()

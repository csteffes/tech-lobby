"""Reconcile the selected cycle’s campaign records in the nonprofit pilot.

Use a registered FEC_API_KEY, e.g. python3 scripts/build_nonprofit_election.py
--cache /tmp/election-review --output /tmp/election-review.json. Compare the
candidate snapshot with data/nonprofit-election.json before replacing it.
The campaign-side ledger is FEC 24K. LD-203s add sources, never payments.
"""
from __future__ import annotations

import argparse
import json
import os
import re
from collections import defaultdict
from decimal import Decimal
from pathlib import Path

if __package__:
    from . import ingest_fec as fec
    from .fec_sources import Sources, write_json
    from .fec_schedule import receipt_class
    from .lda_sources import CONTRIBUTIONS, query
else:
    import ingest_fec as fec
    from fec_sources import Sources, write_json
    from fec_schedule import receipt_class
    from lda_sources import CONTRIBUTIONS, query

# FEC committee ID, LD registrant ID, profile slug, alternate PAC names on LD-203.
PACS = {
    "C00216127": (36105, "dentons-us-llp", ["Dentons PAC"]),
    "C00615690": (297294, "bose-public-affairs-group", []),
    "C00893883": (401108415, "americans-for-responsible-innovation", []),
}
RECIPIENTS = ("C00928374", "C00928390", "C00930503")
def normalize(value: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", value.upper())


def disclosure_sources(sources, registrant, names):
    # Only organization reports identify a registrant PAC. Exclude lobbyist reports.
    history = defaultdict(list)
    for year in (sources.cycle - 1, sources.cycle):
        if str(year) > sources.cutoff[:4]:
            continue
        for report in query(dict(registrant_id=registrant, filing_year=year),
                            endpoint=CONTRIBUTIONS, refresh=True, offline=sources.offline):
            if (report["registrant"]["id"] == registrant and report["filer_type"] == "organization"
                    and report["dt_posted"][:10] <= sources.cutoff):
                history[report["filing_year"], report["filing_period"]].append(report)
    if not history:
        raise ValueError(f"No organization disclosures for {registrant}")
    reports, matches = [], defaultdict(list)
    for (year, period), versions in sorted(history.items()):
        versions.sort(key=lambda r: r["dt_posted"])
        if (versions[0]["filing_type"] not in ("MM", "YY")
                or any(r["filing_type"] not in ("MA", "YA") for r in versions[1:])
                or len({r["dt_posted"] for r in versions}) != len(versions)):
            raise ValueError(f"Ambiguous LD-203 report history for {registrant} {year} {period}")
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


def campaign_gifts(rows, committees, candidates, matches, sources):
    gifts = {}
    for row in rows:
        if row[5] != "24K" or row[19] == "X":
            continue
        date = fec.iso(row[13])
        if not date or not sources.start <= date <= min(sources.cutoff, sources.end):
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
        identity = row[0], row[18], row[17]
        if not row[17] or not row[18] or identity in gifts:
            raise ValueError("Check FEC transaction ID or superseded amendment")
        gifts[identity] = gift
    return sorted(gifts.values(), key=lambda gift: (gift["date"], gift["id"]), reverse=True)


def public_first(sources, committees):
    # Match the filer address on the committee master to the contribution.
    # Keep PUBLIC FIRST (C00930503) separate and hold ambiguous names out of totals.
    identity = committees["C30003586"]
    if (identity[1] != "PUBLIC FIRST ACTION INC." or not identity[3].startswith("1930 18TH ST NW")
            or identity[7] != "20009"):
        raise ValueError("Reverify Public First Action identity")
    receipts = {}
    for recipient in RECIPIENTS:
        filters = dict(committee_id=recipient, sort="-contribution_receipt_amount",
                       two_year_transaction_period=sources.cycle)
        for row in sources.pages("schedules/schedule_a", filters, keyset=True):
            if row["committee_id"] != recipient:
                raise ValueError("Receipt page for unexpected committee")
            if row["memoed_subtotal"] or row.get("memo_code") == "X":
                continue
            donor = row["contributor_name"] or ""
            tracked = row["contributor_id"] == "C00930503"
            if not tracked and normalize(donor) not in {"PUBLICFIRSTACTION", "PUBLICFIRSTACTIONINC"}:
                continue
            address = normalize((row["contributor_street_1"] or "") + (row["contributor_street_2"] or ""))
            purpose = " ".join(v for v in (row["receipt_type_full"], row.get("memo_text")) if v)
            category = receipt_class("SA" + row["line_number"], purpose, False, row["entity_type"])
            if not tracked and category not in ("contribution", "in-kind"):
                raise ValueError(f"Verify receipt purpose on {row['image_number']}")
            if tracked:
                if row["entity_type"] != "PAC" or donor != "PUBLIC FIRST":
                    raise ValueError(f"Check committee transfer {row['image_number']}")
            elif (row["entity_type"] != "ORG" or row["contributor_id"] or row["contributor_zip"] != identity[7]
                    or not address.startswith("193018THSTNWSTEB2") or row["contributor_state"] != "DC"):
                raise ValueError(f"Verify contributor on {row['image_number']}")
            key = (recipient, row["file_number"], row["transaction_id"])
            if key in receipts or not all(key):
                raise ValueError("Review receipt amendments before inclusion")
            date = row["contribution_receipt_date"][:10]
            if not sources.start <= date <= min(sources.cutoff, sources.end):
                raise ValueError("Receipt outside pilot cycle")
            receipts[key] = {
                "id": key[2], "donor": donor, "recipientId": recipient,
                "date": date, "amount": row["contribution_receipt_amount"],
                "file": row["file_number"], "image": row["image_number"],
                "amendment": row["amendment_indicator"], "donorCommittee": row["contributor_id"],
                "line": row["line_number"], "purpose": row["receipt_type_full"],
            }
    return sorted(receipts.values(), key=lambda row: row["date"], reverse=True)


def electioneering(sources):
    # Treat one payment naming several candidates as one communication.
    payments = {}
    for row in sources.pages("electioneering", dict(committee_id="C30003586")):
        if not sources.start <= row["public_distribution_date"] <= min(sources.cutoff, sources.end):
            continue
        if (row["committee_id"] != "C30003586" or row["amendment_indicator"] != "N"
                or not row["sb_link_id"] or not row["candidate_id"]):
            raise ValueError("Review changed electioneering identity or amendment")
        key = row["file_number"], row["sb_link_id"]
        payment = {
            "filerId": row["committee_id"], "file": row["file_number"],
            "image": row["sb_image_num"], "payee": row["payee_name"], "purpose": row["purpose_description"],
            "amount": row["disbursement_amount"], "paid": row["disbursement_date"],
            "distributed": row["public_distribution_date"],
        }
        prior, candidates, count = payments.setdefault(key, (payment, {}, row["number_of_candidates"]))
        if (prior != payment or count != row["number_of_candidates"]
                or row["candidate_id"] in candidates):
            raise ValueError("Inconsistent duplicate electioneering transaction")
        candidates[row["candidate_id"]] = fec.person_case(row["candidate_name"])
    communications = []
    for payment, candidates, count in payments.values():
        if len(candidates) != count:
            raise ValueError("Missing candidate rows on electioneering communication")
        named = [dict(candidateId=cid, candidate=name) for cid, name in sorted(candidates.items())]
        communications.append({**payment, **named[0], "candidates": named})
    return sorted(communications, key=lambda r: (r["distributed"], r["file"], r["image"]))


def build(sources):
    def rows(stem):
        return fec.rows(sources.bulk(f"{stem}{sources.cycle % 100:02}.zip"))
    committees = {r[0]: r for r in rows("cm")}
    candidates = {r[0]: r for r in rows("cn")}
    selected = defaultdict(list)
    for row in rows("pas2"):
        if row[0] in PACS:
            selected[row[0]].append(row)
    pacs = []
    for committee, (registrant, slug, aliases) in PACS.items():
        name = committees[committee][1]
        reports, matches = disclosure_sources(sources, registrant, {normalize(n) for n in [name, *aliases]})
        pacs.append({
            "slug": slug, "committeeId": committee, "name": name,
            "registrant": registrant, "reports": reports,
            "gifts": campaign_gifts(selected[committee], committees, candidates, matches, sources),
        })
    receipts = public_first(sources, committees)
    communications = electioneering(sources)
    return {
        "cycle": sources.cycle, "reviewed": min(sources.page_dates),
        "pacs": pacs, "receipts": receipts,
        "publicKnowledge": disclosure_sources(sources, 315012, set())[0],
        "communications": communications,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cycle", type=int, default=fec.CYCLE)
    parser.add_argument("--cache", type=Path, default=fec.CACHE)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--offline", action="store_true")
    args = parser.parse_args()
    if not args.offline and os.environ.get("FEC_API_KEY", "") in ("", "DEMO_KEY"):
        parser.error("Use a registered FEC_API_KEY or --offline with verified API pages")
    if args.cycle != fec.CYCLE and args.output.resolve() == fec.DATA / "nonprofit-election.json":
        parser.error("Use a cycle-specific output file for a new cycle")
    sources = Sources(args.cache, args.cycle, args.offline)
    output = build(sources)
    prior = json.loads(args.output.read_text()) if args.output.exists() else {}
    if prior and prior.get("cycle", fec.CYCLE) != sources.cycle:
        raise ValueError("Refusing to replace another cycle")
    if prior and any(prior[k] and not output[k] for k in ("communications", "publicKnowledge", "receipts")):
        raise ValueError("Election source unexpectedly empty")
    write_json(args.output, output)


if __name__ == "__main__":
    main()

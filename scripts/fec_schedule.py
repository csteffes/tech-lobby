"""Resolve FEC report families before counting periodic Schedule E and Schedule A entries."""

from __future__ import annotations

import csv
import hashlib
import io
import json
import os
import re
from collections import defaultdict
from datetime import datetime
from decimal import Decimal

if __package__:
    from .fec_sources import write_json
else:
    from fec_sources import write_json


def cents(value):
    amount = Decimal(str(value or 0)) * 100
    if not amount.is_finite() or amount != int(amount):
        raise ValueError("Invalid currency precision")
    return int(amount)


def day(value):
    return datetime.strptime(value, "%Y%m%d").date().isoformat()


def parse_form(number, raw, *, include_receipts=True):
    """FEC 8.x electronic filing fields. Keep the report and transaction scopes separate."""
    rows = csv.reader(io.StringIO(raw.decode("latin-1")), delimiter="\x1c")
    hdr, cover = next(rows), next(rows)
    if hdr[:2] != ["HDR", "FEC"] or not hdr[2].startswith("8.") or cover[0][:3] not in ("F3X", "F3N", "F3A"):
        raise ValueError(f"Unexpected FEC report schema for {number}")
    pac = cover[0].startswith("F3X")
    offset = 0 if pac else 1
    return dict(file=str(number), committee=cover[1], form=cover[0], type=cover[9+offset],
                family=(hdr[5].upper().removeprefix("FEC-") or str(number)),
                version=int(hdr[6] or 0) if len(hdr)>6 else 0, start=day(cover[13+offset]), end=day(cover[14+offset]),
                independentCents=cents(cover[52]) if pac else 0,
                rows=[row + [""] * max(0, 44 - len(row)) for row in rows if row and (row[0] == "SE" or (include_receipts and row[0].startswith("SA")))])


def current_reports(reports):
    """Restrict changes to the same filer, form and report family. Quarantine conflicting versions."""
    versions = defaultdict(dict)
    for r in reports:
        key = (r["committee"], "F3X" if r["form"].startswith("F3X") else "F3", r["family"])
        if not r["family"] or r["start"] > r["end"]:
            raise ValueError("Missing report family or invalid coverage dates")
        old = versions[key].get(r["version"])
        if old and old["file"] != r["file"]:
            raise ValueError(f"Ambiguous amendments for {key}")
        versions[key][r["version"]] = r
    latest = {}
    for history in versions.values():
        record = history[max(history)]
        cid = record["committee"]
        if record["file"] in latest:
            raise ValueError("A filing number cannot identify multiple committees")
        for previous in latest.values():
            if cid == previous["committee"] and record["start"] <= previous["end"] and record["end"] >= previous["start"]:
                raise ValueError(f"Overlapping reports {record['file']} and {previous['file']} for {cid}")
        latest[record["file"]] = {**record, "replaces": sorted(
            v["file"] for v in history.values() if v["file"] != record["file"])}
    return latest


def schedule_e(report, require_tie=True):
    seen = set()
    rows = []
    for r in report["rows"]:
        if r[0] != "SE" or r[42] == "X":
            continue
        if not r[2] or r[2] in seen or r[1] != report["committee"]:
            raise ValueError(f"Unverified Schedule E transaction on {report['file']}")
        seen.add(r[2])
        rows.append(dict(spe_id=r[1], tran_id=r[2], exp_amo=r[20], sup_opp=r[26],
                         cand_id=r[27], cand_name=f"{r[28]}, {r[29]} {r[30]} {r[32]}".strip(),
                         can_office_state=r[35], can_office_dis=r[34], can_office=r[33], cand_pty_aff="",
                         dissem_dt=day(r[19]) if r[19] else "", exp_date=day(r[21]) if r[21] else "",
                         file_num=report["file"], prev_file_num="", image_num="", basis="regular"))
    if require_tie and sum(cents(r["exp_amo"]) for r in rows) != report["independentCents"]:
        raise ValueError(f"Schedule E does not reconcile to line 24 on report {report['file']}")
    return rows


def load_periodic(sources, ids, registry):
    """Use reviewed pointers as a replayable baseline and refresh the FEC inventory when keyed."""
    saved = json.loads(registry.read_text()).get(str(sources.cycle), [])
    entries = {row["file"]: row for row in saved if row["committee"] in ids}
    mode = "verified archive"
    refresh = sources.cache / "periodic.json"
    if (sources.offline or not os.environ.get("FEC_API_KEY")) and refresh.is_file():
        records = json.loads(refresh.read_text())
        if {r["committee"] for r in records} - ids:
            records = [r for r in records if r["committee"] in ids]
        entries = {r["file"]: r for r in records}
        mode = "cached OpenFEC reports"
    elif not sources.offline and os.environ.get("FEC_API_KEY"):
        for cid in sorted(ids):
            active = set()
            for row in sources.pages("reports/pac-party", dict(committee_id=cid, cycle=sources.cycle,
                                                             most_recent="true", max_receipt_date=sources.cutoff)):
                if row.get("report_type") in ("24", "48"):
                    continue
                if not row.get("coverage_start_date") or not row.get("coverage_end_date"):
                    raise ValueError(f"Missing report coverage for {cid}")
                number = str(row["file_number"])
                received = row["receipt_date"][:10]
                if (received > sources.cutoff or row["coverage_start_date"][:10] < sources.start
                        or row["coverage_end_date"][:10] > sources.end):
                    continue
                if (row["committee_id"] != cid or row.get("is_amended") or number in active
                        or not number.isdigit() or (row.get("most_recent_file_number")
                        and int(row["most_recent_file_number"]) != int(number))):
                    raise ValueError("Inconsistent report identity or superseded filing")
                active.add(number)
                if number not in entries:
                    archive, raw = sources.locate(number, received)
                    entries[number] = dict(file=number, committee=cid, archive=archive, sha256=hashlib.sha256(raw).hexdigest())
            if not active and any(m["committee"] == cid for m in entries.values()):
                raise ValueError(f"OpenFEC returned no current filings for {cid}")
            # Previously reviewed pointers are replay-only. A current API inventory takes
            # precedence even if an amendment changed the period or deleted an allocation.
            entries = {n: m for n, m in entries.items() if m["committee"] != cid or n in active}
        mode = "OpenFEC reports"
    all_reports = []
    for n, meta in sorted(entries.items()):
        report = parse_form(n, sources.form(n, meta["archive"], meta["sha256"]), include_receipts=False)
        if report["committee"] != meta["committee"] or not sources.start <= report["start"] <= report["end"] <= sources.end:
            raise ValueError(f"Unexpected committee or period on FEC report {n}")
        all_reports.append({**report, "sha256": meta["sha256"], "archive": meta["archive"]})
    latest = current_reports(all_reports)
    if mode == "OpenFEC reports":
        write_json(refresh, list(entries.values()))
    return latest, mode


def effective_notices(rows):
    by_file, parents = defaultdict(set), defaultdict(set)
    for r in rows:
        prior = r["prev_file_num"]
        if not r["file_num"] or not r["spe_id"]:
            raise ValueError("Missing rapid report identity")
        parents[r["spe_id"], r["file_num"]].add(prior)
        if prior:
            by_file[(r["spe_id"], prior)].add(r["file_num"])
    if any(len(children) > 1 for children in (*by_file.values(), *parents.values())):
        raise ValueError("Conflicting amendments to a rapid report")
    for key in by_file:
        seen = set()
        while key in by_file:
            if key in seen:
                raise ValueError("Circular rapid-report amendment")
            seen.add(key)
            key = (key[0], next(iter(by_file[key])))
    return [r for r in rows if (r["spe_id"], r["file_num"]) not in by_file]


def reconcile(reports, notices, summaries, cutoff, iso):
    """Keep notices outside periodic coverage in their own provisional series.

    When the periodic series fails a same-period control total it is withheld, never
    supplemented with notices from inside that period to force agreement.
    """
    coverage, by_id = {}, defaultdict(list)
    for report in reports.values():
        by_id[report["committee"]].append(report)
    regular, provisional = [], []
    for cid, summary in sorted(summaries.items()):
        ledger, included = [], []
        through = summary.get("through")
        for report in sorted(by_id[cid], key=lambda x: x["start"]):
            if through and report["end"] <= through:
                items = schedule_e(report, require_tie=False)
                ledger.extend(items)
                report = {**report, "lineGapCents": report["independentCents"] - sum(cents(r["exp_amo"]) for r in items)}
                included.append({k: v for k, v in report.items() if k != "rows"})
        actual = sum(cents(r["exp_amo"]) for r in ledger)
        expected = summary.get("independentExpenditures")
        gap = None if expected is None else cents(expected) - actual
        ok = bool(through and gap == 0 and not any(r["lineGapCents"] for r in included))
        if ok:
            regular.extend(ledger)
        coverage[cid] = dict(through=through, reports=included, reported=expected, scheduled=actual / 100,
                             gap=None if gap is None else gap/100, reconciled=ok, provisionalCount=0)
    seen = set()
    visible = [r for r in notices if not r.get("receipt_dat") or (iso(r["receipt_dat"]) or "9999") <= cutoff]
    for row in effective_notices(visible):
        state = coverage.get(row["spe_id"])
        if not state:
            continue
        when = iso(row["dissem_dt"]) or iso(row["exp_date"])
        if not when or when > cutoff:
            continue
        if state["through"] and when <= state["through"]:
            continue
        identity = row["spe_id"], row["file_num"], row.get("tran_id")
        if not identity[-1] or identity in seen:
            raise ValueError(f"Missing or duplicate rapid report transaction on {identity[1]}")
        seen.add(identity)
        state["provisionalCount"] += 1
        provisional.append({**row, "basis": "notice"})
    return regular, provisional, coverage


def receipt_class(line, purpose, memo, kind):
    text = re.sub(r"[^A-Z0-9]+", " ", purpose.upper()).strip()
    if memo:
        return "memo"
    for pattern, category in (
            (r"\b(AD|ADVERTISING|ADS|YOUTUBE) REVENUE\b", "advertising revenue"),
            (r"\b(DIGITAL REVENUE|MONETIZATION EARNINGS)\b", "platform revenue"),
            (r"\bOFFSET\b", "offset"),
            (r"\b(REFUND|REBATE|REIMBURSEMENT|CREDIT|RETURN)\b", "refund or rebate"),
            (r"\b(LOAN|INTEREST|INCOME|DIVIDEND)\b", "other income or loan"),
            (r"\bTRANSFER\b", "transfer"),
            (r"\bIN KIND\b", "in-kind")):
        if re.search(pattern, text):
            return category
    if kind != "ORG":
        return "identity review"
    if line in ("SA11AI", "SA11A", "SA11C") or text in ("CONTRIBUTION", "DONATION", "POLITICAL CONTRIBUTION", "CONTRIBUTION NON CONTRIBUTION ACCOUNT"):
        return "contribution"
    return "purpose review"


# A broad name pattern can nominate a receipt but cannot establish an affiliation.
# Exact legal names seen on Schedule A. Subsidiaries require separate review.
ORGANIZATION_NAMES = {
    "a16z": {"A16Z CAPITAL MANAGEMENT LLC", "ANDREESSEN HOROWITZ CAPITAL MANAGEMENT"},
    "paradigm": {"PARADIGM OPERATIONS LP"},
    "netchoice": {"NETCHOICE"},
    "lightspeed": {"LIGHTSPEED MANAGEMENT COMPANY LLC"},
    "us-chamber": {"US CHAMBER OF COMMERCE"},
}


def classify_organizations(candidates, sources):
    """Require the actual filing and an affirmative classification, including for line 17."""
    grouped = defaultdict(list)
    for record in candidates:
        grouped[(record["committeeId"], record["file"])].append(record)
    parsed, results = [], []
    for (committee, number), payments in sorted(grouped.items()):
        if not number.isdigit() or not all(p["transactionId"] for p in payments):
            results.extend({**p, "classification": "identity review"} for p in payments)
            continue
        archive, raw = sources.locate(number, day(payments[0]["image"][:8]))
        report = parse_form(number, raw)
        if report["committee"] != committee:
            raise ValueError(f"FEC payer misalignment for {number}")
        report["archive"] = archive
        report["sha256"] = hashlib.sha256(raw).hexdigest()
        parsed.append(report)
    effective = current_reports(parsed)
    active = set(effective)
    version_file = sources.cache / "receipt-versions.json"
    if not sources.offline and os.environ.get("FEC_API_KEY") and effective:
        active.clear()
        numbers = sorted(effective)
        for start in range(0, len(numbers), 40):
            params = dict(file_number=numbers[start:start+40], most_recent="true", max_receipt_date=sources.cutoff)
            for item in sources.pages("filings", params):
                number = str(item["file_number"])
                if (number not in effective or item["committee_id"] != effective[number]["committee"]
                        or item.get("is_amended") or number in active):
                    raise ValueError("Unexpected Schedule A version")
                active.add(number)
        if not active:
            raise ValueError("No Schedule A filings verified as current")
        write_json(version_file, dict(files=numbers, active=sorted(active)))
    elif version_file.exists():
        history = json.loads(version_file.read_text())
        if history["files"] != sorted(effective):
            raise ValueError("Cached Schedule A versions do not cover these filings")
        active = set(history["active"])
    for (committee, number), payments in grouped.items():
        if number in {r["file"] for r in parsed} and number not in active:
            results.extend({**p, "classification": "superseded"} for p in payments)
    for number, report in effective.items():
        if number not in active:
            continue
        rows = defaultdict(list)
        for r in report["rows"]:
            if r[0].startswith("SA"):
                rows[r[2]].append(r)
        for entry in grouped[(report["committee"], number)]:
            matches = rows[entry["transactionId"]]
            result = {**entry, "classification": "identity review"}
            if len(matches) == 1:
                r = matches[0]
                def normalized(s):
                    return re.sub("[^A-Z0-9]", "", s.upper())
                amount = cents(r[20])
                if (r[1] == entry["committeeId"] and normalized(r[6]) == normalized(entry["contributor"])
                        and day(r[19]) == entry["date"] and abs(amount - cents(entry["amount"])) < 100):
                    purpose = " ".join(v for v in (r[22], r[43]) if v.strip()).strip()
                    result.update(classification=receipt_class(r[0], purpose, r[42] == "X", r[5]),
                                  amount=amount / 100, amountCents=amount, purpose=purpose, line=r[0],
                                  archive=report["archive"], reportFamily=report["family"],
                                  reportVersion=report["version"], sha256=report["sha256"])
            if (result["classification"] in ("contribution", "in-kind")
                    and entry["contributor"] not in ORGANIZATION_NAMES.get(entry["entity"], set())):
                result["classification"] = "identity review"
            results.append(result)
    return sorted(results, key=lambda r: (-r["amount"], r["committeeId"], r["file"], r["transactionId"]))

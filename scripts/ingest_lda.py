#!/usr/bin/env python3
"""Reconcile official House XML with LDA.gov IDs and original disclosure pages.

Run with --offline to replay the raw cache. Only a completely paginated API
window advances the posting watermark. Public totals are built separately.
"""
from __future__ import annotations

import argparse
import json
import re
import time
from collections import defaultdict
from datetime import date, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from zoneinfo import ZoneInfo

if __package__:
    from .build_network_evidence import key, printed_pages, page_keys
    from .build_snapshot import match_categories
    from .lda_calendar import as_of, calendar
    from .lda_history import check_registrations
    from .lda_sources import API, BASE, CACHE, archives, atomic, digest, posted, query, request, save
    from .lda_house import archive_name, form_quarter, read_quarter, registrations
else:
    from build_network_evidence import key, printed_pages, page_keys
    from build_snapshot import match_categories
    from lda_calendar import as_of, calendar
    from lda_history import check_registrations
    from lda_sources import API, BASE, CACHE, archives, atomic, digest, posted, query, request, save
    from lda_house import archive_name, form_quarter, read_quarter, registrations

DATA = Path(__file__).resolve().parents[1] / "data"
EASTERN = ZoneInfo("America/New_York")


def compact(filing: dict) -> dict:
    client = filing.get("client") or {}
    registrant = filing.get("registrant") or {}
    activities = []
    for activity in filing.get("lobbying_activities") or []:
        activities.append(
            {
                "code": activity.get("general_issue_code"),
                "issue": activity.get("general_issue_code_display"),
                "description": activity.get("description") or "",
                "entities": [e.get("name") for e in (activity.get("government_entities") or []) if e.get("name")],
                "lobbyists": [
                    {
                        "id": person.get("id"),
                        "name": " ".join(
                            part
                            for part in (
                                person.get("first_name"),
                                person.get("middle_name"),
                                person.get("last_name"),
                                person.get("suffix_display"),
                            )
                            if part
                        ),
                        "covered": entry.get("covered_position"),
                        "new": bool(entry.get("new")),
                    }
                    for entry in activity.get("lobbyists") or []
                    for person in [entry.get("lobbyist") or {}]
                ],
            }
        )
    return {
        "filing_uuid": filing.get("filing_uuid"),
        "filing_type": filing.get("filing_type"),
        "filing_type_display": filing.get("filing_type_display"),
        "filing_year": filing.get("filing_year"),
        "filing_period": filing.get("filing_period"),
        "dt_posted": filing.get("dt_posted"),
        "income": filing.get("income"),
        "expenses": filing.get("expenses"),
        "expense_method": filing.get("expenses_method"),
        "document_url": filing.get("filing_document_url"),
        "client_id": client.get("id"),
        "self_filed": client.get("client_self_select"),
        "client_name": client.get("name"),
        "client_state": client.get("state"),
        "client_description": client.get("general_description") or client.get("description"),
        "registrant_id": registrant.get("id"),
        "registrant_name": registrant.get("name"),
        "activities": activities,
    }


def local_stamp(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(EASTERN).replace(tzinfo=None)


def old_records(snapshot):
    companies = {r["slug"]: r for r in snapshot["companies"]}
    for old in snapshot["filings"]:
        if old.get("formType") in ("RR", "RA"):
            continue
        yield dict(filing_uuid=old["uuid"], dt_posted=old["posted"], client_name=old["clientName"],
                   registrant_name=old["registrantName"], client_id=old.get("clientId"),
                   registrant_id=old.get("registrantId"), self_filed=old.get("selfFiled"),
                   client_description=companies[old["companySlug"]].get("description"),
                   previous_slug=old["companySlug"], previous_type=old["orgType"],
                   previous_name=old["companyName"], house_document=old.get("houseDocument"),
                   previous_source=old.get("activitySource"), previous_status=old.get("amountStatus"), previous_amount=old["amount"],
                   excerpt=old["excerpt"], period_id=old["periodId"])


def api_period(row):
    n = form_quarter(row["filing_type"])
    return f"{row['filing_year']}-q{n}" if n else None


def api_index(cutoff, include_registrations=False):
    """Include cached lookup pages as well as the complete posting-date windows."""
    records = {}
    for path in sorted(API.glob("*.json")):
        request_record = json.loads(path.read_text())
        if not request_record["url"].startswith(BASE):
            continue
        for item in request_record["data"]["results"]:
            accepted = api_period(item) or (include_registrations and item["filing_type"] in ("RR", "RA"))
            if accepted and local_stamp(item["dt_posted"]).date() <= cutoff:
                uid = item["filing_uuid"]
                if uid not in records or records[uid][0] < request_record["retrievedAt"]:
                    records[uid] = (request_record["retrievedAt"], compact(item))
    return [item for _, item in records.values()]


def cents(amount):
    return None if amount in ("", None) else Decimal(str(amount)).quantize(Decimal("0.01"))


def choose(row, candidates):
    """Require a unique timestamp/content link. Never join on a name alone."""
    stamp = datetime.fromisoformat(row["signed"])
    amount = cents(row["expenses"] or row["income"])
    text = key(" ".join(a["description"] for a in row["activities"]))
    matches = {}
    for item in candidates:
        delta = abs((local_stamp(item["dt_posted"]) - stamp).total_seconds())
        if delta > 180:
            continue
        client = key(item["client_name"]) == key(row["client_name"])
        firm = key(item["registrant_name"]) == key(row["registrant_name"])
        if "excerpt" in item:
            if item.get("previous_source") == "lda+print":
                continue
            if item.get("house_document") and item["house_document"] != row["house_document"]:
                continue
            snippet = key(item["excerpt"])
            if not snippet or snippet not in text:
                continue
            reported = cents(item["previous_amount"])
        else:
            # API client/registrant names can be updated retroactively. In that
            # case insist on the same registrant ID and a print comparison.
            rid = row.get("senate_id_raw", "").split("-")[0].strip()
            if item["filing_type"].rstrip("Y") != row["filing_type"] or not (client or firm or (rid and rid == str(item["registrant_id"]))):
                continue
            reported = cents(item.get("expenses") or item.get("income"))
        if amount != reported:
            continue
        if delta and not (client and firm and amount is not None):
            continue
        if "excerpt" in item and not (client or firm) and (delta or len(snippet) < 18):
            continue
        matches[item["filing_uuid"]] = item
    return next(iter(matches.values())) if len(matches) == 1 else None


def get_print(uid, offline):
    path = CACHE / (uid + ".html")
    if not path.exists() and not offline:
        time.sleep(0.55)
        raw, _ = request(f"https://lda.gov/filings/public/filing/{uid}/print/")
        if b"LOBBYING REPORT" not in raw:
            raise ValueError(f"Not an LD-2 form: {uid}")
        atomic(path, raw)
    return path.read_text() if path.exists() else None


def amount_status(row, html):
    amount = cents(row.get("expenses") or row.get("income"))
    if amount is not None:
        return "zero" if amount == 0 else "reported"
    if html:
        checks = re.findall(r'Less than \$5,000</td>\s*<td><input([^>]+)>', html)
        if any("checked" in checkbox for checkbox in checks):
            return "below-threshold"
    return "undisclosed"


def lookup(row, offline):
    day = date.fromisoformat(row["signed"][:10])
    params = {"filing_dt_posted_after": day.isoformat(),
              "filing_dt_posted_before": (day + timedelta(days=1)).isoformat()}
    rid = row["senate_id_raw"].split("-")[0].strip()
    if rid.isdecimal():
        params["registrant_id"] = rid
    else:
        params["client_name"] = row["client_name"]
    try:
        matches = [compact(r) for r in query(params, offline=offline) if api_period(r) == row["period_id"]]
    except FileNotFoundError:
        return None
    return choose(row, matches)


def reconcile(row, previous, api, offline):
    if previous and api and previous["filing_uuid"] != api["filing_uuid"]:
        return None, "Conflicting UUIDs"
    match = api or previous
    if not match:
        return None, "No unique LDA.gov filing UUID"
    uid = match["filing_uuid"]
    if not re.fullmatch(r"[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}", uid):
        raise ValueError("Invalid filing identifier")
    # Value and issue text come from the actual LD-2. The API can return no
    # activities whatsoever for an otherwise detailed, non-empty disclosure.
    renamed = api and all(key(api[k]) != key(row[k]) for k in ("registrant_name", "client_name"))
    mismatch = renamed or (api is not None and page_keys(api["activities"]) != page_keys(row["activities"]))
    amount_missing = row["expenses"] is None and row["income"] is None
    html = None
    if mismatch or (amount_missing and not (previous or {}).get("previous_status")):
        html = get_print(uid, offline)
        if renamed and (not html or key(row["client_name"]) not in key(html)):
            return None, "Original name not found in print"
        if mismatch and (not html or page_keys(printed_pages(uid, False)) != page_keys(row["activities"])):
            return None, "API activity discrepancy not confirmed by original print"
    status = amount_status(row, html)
    if status == "undisclosed" and previous and previous.get("previous_status") == "below-threshold":
        status = previous["previous_status"]
    old = previous or {}
    names = row if renamed else match
    output = {**old, **row, "filing_uuid": uid, "dt_posted": match["dt_posted"],
              "document_url": f"https://lda.gov/filings/public/filing/{uid}/print/",
              "registrant_name": old.get("registrant_name") or names["registrant_name"],
              "client_name": old.get("client_name") or names["client_name"],
              "client_description": match.get("client_description") or old.get("client_description"),
              "registrant_id": match.get("registrant_id"), "client_id": match.get("client_id"),
              "amount_status": status, "activity_source": "house+print" if mismatch else old.get("previous_source") or "house"}
    # The House selfSelect checkbox occasionally conflicts with the LDA
    # client's self-selection. Keep an explicit API value (including False)
    # across refreshes. The amount field itself cannot determine this.
    if api and api.get("self_filed") is not None:
        output["self_filed"] = api["self_filed"]
    elif old.get("self_filed") is not None:
        output["self_filed"] = old["self_filed"]
    # The filing API supplies stable lobbyist IDs while House XML does not.
    # Bind entire rosters to a single activity, never to a guessed name.
    if api:
        by_issue = defaultdict(list)
        for page in api["activities"]:
            by_issue[page["code"], key(page["description"])].append(page)
        for page in output["activities"]:
            matching = by_issue[page["code"], key(page["description"])]
            if len(matching) == 1 and len(matching[0]["lobbyists"]) == len(page["lobbyists"]):
                page["api_lobbyists"] = matching[0]["lobbyists"]
                page["issue"] = matching[0]["issue"]
    # House XML carries the complete Senate identifier as filed. Keep that
    # distinct from the nested API client ID, whose encoding can differ.
    raw_id = row["senate_id_raw"].split("-")[0].strip()
    if not output["registrant_id"] and raw_id.isdecimal():
        output["registrant_id"] = int(raw_id)
    return output, None


def incremental(cutoff, offline):
    path = CACHE / "posting-watermark.json"
    last = json.loads(path.read_text()) if path.exists() else {}
    if offline:
        if not last or not last["from"] <= cutoff.isoformat() <= last["through"]:
            raise ValueError("No complete cached API posting window for this date")
        start, end_date = date.fromisoformat(last["from"]), date.fromisoformat(last["through"])
    else:
        # Hosted caches are expendable. If one expires after a missed schedule,
        # bridge the gap from the last verified public release. A held candidate
        # must not advance the effective public cursor past intervening filings.
        coverage = DATA / "lda-coverage.json"
        if coverage.exists():
            public = json.loads(coverage.read_text())
            if public["status"] != "reconciled" or public["unresolved"]:
                raise ValueError("Unverified public posting checkpoint")
            window = public["apiWindow"]
            if not last or window["through"] < last["through"]:
                last = window
        start = date.fromisoformat(last["through"]) if last else cutoff
        if start > cutoff:
            raise ValueError("Posting checkpoint is newer than the requested cutoff")
        start -= timedelta(days=7)
        end_date = cutoff
    # Queue all form types. Process dates, not filing periods, so amendments to
    # older reporting periods survive. Re-scan the trailing week on every run.
    count = 0
    cursor = start
    while cursor <= end_date:
        end = min(end_date, cursor + timedelta(days=6))
        records = posted(cursor, end, refresh=not offline, offline=offline)
        count += len(records)
        cursor = end + timedelta(days=1)
    if offline:
        if last["records"] != count:
            raise ValueError("Cached API window count changed since the last successful run")
        return last
    return {"from": start.isoformat(), "through": cutoff.isoformat(), "records": count,
            "firstPostingDate": last.get("firstPostingDate", start.isoformat())}


def effective_version(report, history, offline):
    """Some registrants have newer API reports outside the House ZIP."""
    versions = sorted(history, key=lambda r: local_stamp(r["dt_posted"]))
    if not versions or local_stamp(versions[-1]["dt_posted"]) <= local_stamp(report["dt_posted"]):
        return report, None
    last = versions[-1]
    if len(versions) > 1 and versions[-2]["dt_posted"] == last["dt_posted"]:
        return None, "Conflicting latest LDA reports"
    uid = last["filing_uuid"]
    html = get_print(uid, offline)
    if not html:
        return None, "Later LDA version requires an original print"
    pages = list(printed_pages(uid, False))
    if not pages and not last["filing_type"].endswith("Y"):
        return None, "No activity pages found on a later report"
    if not any(match_categories(a["description"]) for a in pages):
        return None, None
    if last["activities"] and page_keys(last["activities"]) != page_keys(pages):
        return None, "Newer API report disagrees with print"
    return {**report, **last, "activities": last["activities"] or pages,
            "activity_source": "lda+print", "amount_status": amount_status(last, html),
            "house_document": None, "replaces": [*report["replaces"], report["house_document"]],
            "replaced_uuids": [v["filing_uuid"] for v in versions[:-1]]}, None


def registration_links(rows, api, prior):
    """Only attach a Senate link to a unique issue, name, timestamp and form match."""
    original = {(r["houseDocument"], r["signedLocal"], r["formType"], key(r["specificIssues"])): r.get("documentUrl")
                for r in prior}
    by_time = defaultdict(list)
    for item in api:
        by_time[local_stamp(item["dt_posted"]).isoformat(), item["filing_type"]].append(item)
    for row in rows:
        text = key(row["specificIssues"])
        candidates = by_time[row["signedLocal"], row["formType"]]
        urls = {a["document_url"] for a in candidates
                if any(text == key(p["description"]) for p in a["activities"])
                and (key(a["registrant_name"]) == key(row["registrant"]) or key(a["client_name"]) == key(row["client"]))}
        previous = original.get((row["houseDocument"], row["signedLocal"], row["formType"], text))
        row["documentUrl"] = previous or (next(iter(urls)) if len(urls) == 1 else None)


def delta_issues(index, records, seen, start):
    """Hold positive API-only filings until the archival series can be verified.

    An earlier version absent from the AI subset may be legitimately superseded
    by a later nonmatching termination or amendment in this same archive.
    """
    by_stamp, latest = defaultdict(list), {}
    for hid, stamp, doc, reg, client, firm in index["history"]:
        by_stamp[stamp].append((hid, reg, client, firm))
        latest[hid] = stamp
    issues = []
    for row in records:
        if (row["filing_uuid"] in seen or row["dt_posted"][:10] < start or
                not any(match_categories(a["description"]) for a in row["activities"])):
            continue
        stamp = local_stamp(row["dt_posted"]).isoformat()
        matches = [hid for hid, reg, client, firm in by_stamp[stamp]
                   if (reg == str(row["registrant_id"]) or firm == key(row["registrant_name"]))
                   and (client == key(row["client_name"]) or reg == str(row["registrant_id"]))]
        if len(matches) == 1 and latest[matches[0]] > stamp:
            continue
        issues.append(dict(period=api_period(row), uuid=row["filing_uuid"],
                           client=row["client_name"], registrant=row["registrant_name"],
                           reason="API issue match has no confirmed House report or later version"))
    return issues


def inherited_profiles(snapshot):
    """Carry a reviewed identity to subsequent filings by an unambiguous House ID."""
    profiles = defaultdict(set)
    for f in snapshot["filings"]:
        if f.get("houseId"):
            profiles[f["houseId"]].add((f["companySlug"], f["companyName"], f["orgType"]))
    return {hid: dict(previous_slug=slug, previous_name=name, previous_type=kind)
            for hid, values in profiles.items() if len(values) == 1 for slug, name, kind in values}


def published_quarters(periods, cutoff):
    """Pin only previously reconciled LD-2 archives, never a new quarter or LD-1."""
    path = DATA / "lda-coverage.json"
    if not path.exists():
        return {}
    coverage = json.loads(path.read_text())
    if coverage["status"] != "reconciled" or coverage["unresolved"]:
        raise ValueError("Unverified public archive checkpoint")
    supported = {pid for pid, *_ in periods}
    pins = {}
    for entry in coverage["periods"]:
        pid = entry["id"]
        if pid not in supported or pid > coverage["throughPeriod"]:
            continue
        name = archive_name(pid)
        checked = entry.get("checkedAt", coverage["checkedAt"])
        if date.fromisoformat(checked) > cutoff:
            # A historical offline run cannot borrow a later public pin.
            continue
        if (name in pins or entry["held"] or entry["published"] <= 0 or
                checked > coverage["apiWindow"]["through"]):
            raise ValueError(f"Invalid published House checkpoint for {pid}")
        pins[name] = {**entry, "checkedAt": checked}
    return pins


def bridge_archive_gaps(window, periods, sources, published, offline):
    """Replay affected postings before the normal overlap, even on a cold runner.

    A late amendment can remove a report from the AI series. Once that posting
    ages out of the ordinary window, a stale ZIP alone would revive the report.
    Include the first live run after restoration to reconcile the transition.
    """
    gaps = {}
    saved = window.get("quarterReplays", {})
    for pid, year, period, _ in periods:
        name = archive_name(pid)
        prior = published.get(name, {})
        if offline:
            if pid not in saved:
                continue
            start, end = saved[pid]["from"], saved[pid]["through"]
        else:
            if not (sources[name].get("fallback") or prior.get("fallback")):
                continue
            start = max(window["firstPostingDate"],
                        (date.fromisoformat(prior["checkedAt"]) - timedelta(days=7)).isoformat())
            end = (date.fromisoformat(window["from"]) - timedelta(days=1)).isoformat()
            if start > end:
                continue
        rows = query({"filing_year": year, "filing_period": period,
                      "filing_dt_posted_after": start, "filing_dt_posted_before": window["from"]},
                     refresh=not offline, offline=offline)
        gaps[pid] = {"from": start, "through": end, "records": len(rows)}
    if offline and gaps != saved:
        raise ValueError("Cached historical LDA posting replay changed")
    if gaps:
        window["quarterReplays"] = gaps


def build(offline=False):
    cutoff = as_of()
    periods = calendar(today=cutoff)
    years = sorted({year for _, year, _, _ in periods})
    names = [archive_name(pid) for pid, *_ in periods] + [f"{year}_Registrations_XML.zip" for year in years]
    # LD-1 filings begin arriving before a new year's first LD-2 is due.
    published = published_quarters(periods, cutoff)
    sources = archives(names, offline, [f"{cutoff.year}_Registrations_XML.zip"], published=published)
    years = sorted(int(name[:4]) for name in sources if name.endswith("_Registrations_XML.zip"))
    window = incremental(cutoff, offline)
    bridge_archive_gaps(window, periods, sources, published, offline)
    previous = json.loads((DATA / "snapshot.json").read_text())
    by_date, api_by_date = defaultdict(list), defaultdict(list)
    for item in old_records(previous):
        if item["previous_source"] == "lda+print" and not offline:
            query({"registrant_id": item["registrant_id"], "client_id": item["client_id"],
                   "filing_year": item["period_id"][:4]}, refresh=True)
        by_date[item["period_id"], local_stamp(item["dt_posted"]).date()].append(item)
    api_series, later_by_name = defaultdict(list), defaultdict(list)
    profiles = inherited_profiles(previous)
    registration_api = []
    for item in api_index(cutoff, include_registrations=True):
        pid = api_period(item)
        if not pid:
            registration_api.append(item)
            continue
        api_by_date[pid, local_stamp(item["dt_posted"]).date()].append(item)
        api_series[pid, item["registrant_id"], item["client_id"]].append(item)
        if item["dt_posted"][:10] >= window["firstPostingDate"]:
            later_by_name[pid, item["registrant_id"], key(item["client_name"])].append(item)
    all_reg, held, reports, related, counts, seen = [], [], [], [], [], set()
    for year in years:
        rows, errors = registrations(year, cutoff)
        all_reg.extend(rows)
        held.extend(errors)
    prior_file = DATA / "lda-registrations.json"
    prior_regs = json.loads(prior_file.read_text()) if prior_file.exists() else {"records": []}
    check_registrations(prior_regs, all_reg)
    registration_links(all_reg, registration_api, prior_regs["records"])
    for pid, year, period, _ in periods:
        filename = archive_name(pid)
        meta = sources[filename]
        index = read_quarter(pid, meta["sha256"], cutoff)
        rows = index["candidates"]
        issues = list(index["held"])
        accepted = []
        for row in rows:
            row.update(period_id=pid, filing_year=year, filing_period=period)
            stamp = datetime.fromisoformat(row["signed"])
            previous_match = choose(row, by_date[pid, stamp.date()])
            api = choose(row, api_by_date[pid, stamp.date()])
            # Older preserved UUIDs may lack a Senate client ID. If a later
            # posting might replace one, resolve the original pair by API.
            # The name is a lookup trigger and never establishes a revision.
            later = previous_match and not previous_match.get("client_id") and any(
                local_stamp(item["dt_posted"]) > local_stamp(previous_match["dt_posted"])
                for item in later_by_name.get((pid, previous_match["registrant_id"], key(previous_match["client_name"])), []))
            if not api and (not previous_match or later):
                api = lookup(row, offline)
            if later and not (api and api.get("client_id")):
                issues.append(dict(period=pid, houseDocument=row["house_document"],
                                   reason="Later posting requires a confirmed LDA client ID"))
                continue
            report, reason = reconcile(row, previous_match, api, offline)
            if report:
                pair = (pid, report.get("registrant_id"), report.get("client_id"))
                if all(pair):
                    report, reason = effective_version(report, api_series.get(pair, []), offline)
                    if not report and not reason:
                        continue
                if report and report["filing_uuid"] in seen:
                    raise ValueError("Multiple House reports matched the same filing UUID")
            if reason:
                issues.append(dict(period=pid, houseDocument=row["house_document"], houseId=row["house_id"],
                                   reason=reason, client=row["client_name"], registrant=row["registrant_name"]))
                continue
            if not report.get("previous_slug"):
                report.update(profiles.get(row["house_id"], {}))
            seen.add(report["filing_uuid"])
            accepted.append(report)
        latest = [max(series, key=lambda r: r["dt_posted"]) for pair, series in api_series.items() if pair[0] == pid]
        issues.extend(delta_issues(index, latest, seen, window["firstPostingDate"]))
        old_count = sum(1 for r in previous["filings"] if r["periodId"] == pid)
        if meta.get("fallback") and old_count != published[filename]["published"]:
            raise ValueError(f"Published House checkpoint differs from prior snapshot in {pid}")
        prior = counts[-1]["published"] if counts else 0
        # A truncated archive or a handful of early disclosures must not advance the site.
        if (not accepted or len(accepted) < 0.75 * (old_count or prior)
                or meta["count"] != sum(index["forms"].values()) + index["afterCutoff"]):
            raise ValueError(f"Unexpected House filing coverage in {pid}, refusing partial release")
        counts.append(dict(id=pid, archive=meta["url"], sha256=meta["sha256"], forms=meta["count"],
                           checkedAt=min(cutoff.isoformat(), meta["checkedAt"][:10], window["through"]),
                           versions=meta["count"] - index["count"] - index["afterCutoff"],
                           groups=index["count"], candidates=len(rows), published=len(accepted),
                           held=len(issues), related=len(index["related"]), xmlRepairs=index["xmlRepairs"],
                           printVerified=sum(r["activity_source"].endswith("+print") for r in accepted)))
        if meta.get("fallback"):
            counts[-1]["fallback"] = meta["fallback"]
        held.extend(issues)
        reports.extend(accepted)
        related.extend(index["related"])
        print(f"{pid}: {len(accepted)} matched, {len(issues)} held", flush=True)

    registrations_checked = min([window["through"], cutoff.isoformat()] +
                                [sources[f"{year}_Registrations_XML.zip"]["checkedAt"][:10] for year in years])
    checked_at = min([registrations_checked] + [row["checkedAt"] for row in counts])
    status = dict(checkedAt=checked_at, throughPeriod=periods[-1][0], apiWindow=window,
                  registrationsCheckedAt=registrations_checked,
                  periods=counts, unresolved=len(held), registrations=len(all_reg), related=len(related),
                  reports=len(reports), status="review" if held else "reconciled", citation=previous["citation"])
    retired = [r for r in previous["filings"] if r["uuid"] not in seen]
    save(CACHE / "coverage.json", {**status, "held": held, "relatedCandidates": related, "retired": retired})
    if held:
        raise ValueError(f"{len(held)} unresolved LDA reports. Review {CACHE / 'coverage.json'} before release")
    raw = "".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) + "\n" for r in reports).encode()
    atomic(CACHE / "filings.jsonl", raw)
    save(CACHE / "registrations.json", {"checkedAt": registrations_checked, "records": all_reg})
    archives_by_period = {entry["id"]: entry["archive"] for entry in counts}
    for row in retired:
        row["archive"] = archives_by_period.get(row["periodId"]) if row.get("houseDocument") else None
    save(CACHE / "meta.json", {"retrieved_at": checked_at, "sha256": digest(raw), "coverage": status,
                               "retired": retired})
    if not offline:
        save(CACHE / "posting-watermark.json", window)
    return status


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--offline", action="store_true", help="Rebuild from previously downloaded archives and API pages")
    build(parser.parse_args().offline)

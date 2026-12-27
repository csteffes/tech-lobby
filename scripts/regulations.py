"""Regulations.gov v4. Keep attachment metadata and names of organizations, never personal comment lists."""
from __future__ import annotations

import json
import os
import re
import time
from datetime import date, datetime, timedelta
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

if __package__:
    from .source_io import CACHE, DATA, digest, fetch, read, save, today
else:
    from source_io import CACHE, DATA, digest, fetch, read, save, today

BASE = "https://api.regulations.gov/v4/"
ZONE = ZoneInfo("America/New_York")
PILOT = {"FDA-2024-D-4488", "ED-2025-OS-0118"}
DOCKET = re.compile(r"\b[A-Z]{2,10}-\d{4}-(?:[A-Z]{1,6}-)?\d{4,5}\b")
PERSONAL = re.compile(r"individual(?: commenter)?|private (?:citizen|individual)|citizen|anonymous|myself|personal|"
                      r"self(?:[- ]employed)?|none|n[/.]?a\.?|no (?:organization|affiliation)|not applicable|"
                      r"unaffiliated|not affiliated|general public|member of the public|on behalf of multiple organizations", re.I)


def eastern(timestamp):
    return datetime.fromisoformat(timestamp.replace("Z", "+00:00")).astimezone(ZONE)


def pages(get, target, filters, page_size=250, max_pages=20):
    """Inclusive overlap is necessary because the cursor has second precision."""
    cursor, seen, expected = None, {}, None
    while True:
        params = {**filters, "page[size]": page_size, "sort": "lastModifiedDate,documentId"}
        if cursor:
            params["filter[lastModifiedDate][ge]"] = cursor
        for number in range(1, max_pages + 1):
            page = get(target, {**params, "page[number]": number})
            rows = page["data"]
            if expected is None:
                expected = int(page["meta"]["totalElements"])
            elif cursor is None and int(page["meta"]["totalElements"]) != expected:
                raise ValueError("Regulations.gov result count changed during pagination")
            before = len(seen)
            for record in rows:
                rid = record["id"]
                if rid in seen and seen[rid] != record:
                    raise ValueError("A record changed during pagination")
                seen[rid] = record
            if len(seen) == expected:
                return list(seen.values())
            if not rows or len(seen) > expected or (number > 1 and len(seen) == before):
                raise ValueError("Incomplete or repeated Regulations.gov page")
        following = eastern(rows[-1]["attributes"]["lastModifiedDate"]).strftime("%Y-%m-%d %H:%M:%S")
        if cursor and following <= cursor:
            raise ValueError("Regulations.gov cursor stalled. Split the date interval before retrying.")
        cursor = following


def inventory(hits):
    """Hash the entire search, including withdrawals, without exporting personal IDs."""
    revisions = []
    active = set()
    for hit in hits:
        cid, attributes = hit["id"], hit["attributes"]
        modified = attributes.get("lastModifiedDate")
        withdrawn = attributes.get("withdrawn", False)
        if not re.fullmatch("[A-Za-z0-9-]+", cid) or not modified or not isinstance(withdrawn, bool):
            raise ValueError("Invalid Regulations.gov comment inventory")
        revisions.append((cid, modified, withdrawn))
        if not withdrawn:
            active.add(cid)
    return digest(json.dumps(sorted(revisions), separators=(",", ":")).encode()), active


def organization_name(info):
    name = (info.get("organization") or "").strip()
    # Do not promote a personal submission just because the sender supplied
    # an employer or pasted their name into the free-text organization box.
    if (not name or info.get("firstName") or info.get("lastName") or info.get("withdrawn") or info.get("reasonWithdrawn")
            or PERSONAL.fullmatch(name) or PERSONAL.fullmatch((info.get("category") or "").strip())
            or re.search(r"@|https?://|[\r\n]|\d{3}[-. ]?\d{3}[-. ]?\d{4}", name, re.I)):
        return None
    return name


def organization_record(get, cid, docket, did, oid, cached):
    """Use the same small public field allowlist for fresh and reused details."""
    if cached is None:
        details = get("comments/" + cid, {"include": "attachments"})
        info = details["data"]["attributes"]
        if details["data"]["id"] != cid:
            raise ValueError("Comment identity mismatch")
        if info.get("withdrawn") or info.get("reasonWithdrawn"):
            return None
        if (info.get("docketId", docket) != docket or
                info.get("commentOn", oid) != oid or info.get("commentOnDocumentId", did) != did):
            raise ValueError("Comment identity mismatch")
        attachments = [a["id"] for a in details.get("included", []) if a["type"] == "attachments"]
    else:
        info = cached.get(cid)
        if not info:
            return None
        if info["document"] != did or info["docket"] != docket:
            raise ValueError("Cached comment identity mismatch")
        attachments = info["attachments"]
    organization = organization_name(info)
    if not organization:
        return None
    if not isinstance(attachments, list) or not all(re.fullmatch(r"[A-Za-z0-9._-]+", aid) for aid in attachments):
        raise ValueError("Invalid Regulations.gov attachment identifier")
    posted = info["postedDate"][:10] if cached is None else info["date"]
    return dict(id=cid, organization=organization, date=date.fromisoformat(posted).isoformat(), docket=docket,
                document=did, attachments=attachments, url="https://www.regulations.gov/comment/" + cid)


def reusable(prior, sha, as_of):
    if os.getenv("REGULATIONS_FULL_REFRESH") == "1" or prior.get("sha256") != sha:
        return False
    try:
        age = as_of - date.fromisoformat(prior["detailsCheckedAt"])
    except (KeyError, ValueError, TypeError):
        return False
    return timedelta() <= age < timedelta(days=30)


def comments(offline, previous):
    """Always verify full lists. Refresh details on changes, at 30 days or on a full archive run.

    checkedAt describes the inventory. Each document retains its own detail
    date. An offline replay uses the archived list date as its clock.
    """
    key = os.getenv("REGULATIONS_API_KEY") or os.getenv("DATA_GOV_API_KEY")
    notices = read(DATA / "federal-register.json")
    catalog = {}
    for row in notices:
        for value in row["docketIds"]:
            for d in DOCKET.findall(value):
                catalog.setdefault(d, []).append(row["id"])
    for d in PILOT:
        catalog.setdefault(d, [])
    has_cache = previous.get("checkedAt") or (CACHE / "regulations" / "index").is_dir()
    if not key and not (offline and has_cache):
        return {**previous, "status": "key required", "dockets": catalog,
                "records": previous.get("records", []), "checkedAt": previous.get("checkedAt")}
    metadata = []

    def get(path, params):
        if not offline:
            time.sleep(3.7)
        raw, meta = fetch(BASE + path + "?" + urlencode(params), api_key=key, offline=offline,
                          cache=CACHE / "regulations", validate=json.loads)
        metadata.append(meta)
        return json.loads(raw)

    documents, checks, selected, seen = {}, {}, [], set()
    inventory_dates = []
    coverage = {}
    prior_rows = {r["id"]: r for r in previous.get("records", [])}
    for docket in sorted(PILOT):
        before = len(seen)
        start = len(metadata)
        docs = pages(get, "documents", {"filter[docketId]": docket})
        inventory_dates.extend(m["checkedAt"] for m in metadata[start:])
        if not docs:
            raise ValueError("Missing pilot docket")
        for doc in docs:
            did = doc["id"]
            attr = doc["attributes"]
            if attr["docketId"] != docket or not did.startswith(docket + "-"):
                raise ValueError("Docket mismatch")
            if attr.get("withdrawn"):
                continue
            oid = attr["objectId"]
            if not oid or did in documents or oid in documents.values():
                raise ValueError("Invalid or repeated Regulations.gov document")
            documents[did] = oid
            start = len(metadata)
            sha, active = inventory(pages(get, "comments", {"filter[commentOnId]": oid}))
            listing_dates = [m["checkedAt"] for m in metadata[start:]]
            inventory_dates.extend(listing_dates)
            if seen & active:
                raise ValueError("Comment belongs to multiple documents")
            seen.update(active)
            prior = previous.get("documentChecks", {}).get(did, {})
            as_of = date.fromisoformat(max(listing_dates)) if offline else today()
            reuse = ("records" in previous and previous.get("documents", {}).get(did) == oid
                     and reusable(prior, sha, as_of))
            start = len(metadata)
            for cid in sorted(active):
                record = organization_record(get, cid, docket, did, oid, prior_rows if reuse else None)
                if record:
                    selected.append(record)
            detail_dates = [m["checkedAt"] for m in metadata[start:]]
            checked = prior["detailsCheckedAt"] if reuse else min(detail_dates or listing_dates)
            if not reuse and checked < min(listing_dates):
                raise ValueError("Regulations.gov details predate the changed inventory")
            checks[did] = dict(sha256=sha, detailsCheckedAt=checked)
        coverage[docket] = len(seen) - before
    save(CACHE / "regulations" / "manifest.json", metadata)
    return dict(status="pilot", checkedAt=min(inventory_dates), dockets=catalog, documentChecks=checks,
                documents=documents, examined=len(seen), coverage=coverage, records=selected)

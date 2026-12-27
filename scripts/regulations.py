"""Regulations.gov v4. Keep attachment metadata and names of organizations, never personal comment lists."""
from __future__ import annotations

import json
import os
import re
import time
from datetime import datetime, timedelta
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

from source_io import CACHE, DATA, fetch, read, save, today

BASE = "https://api.regulations.gov/v4/"
ZONE = ZoneInfo("America/New_York")
PILOT = {"FDA-2024-D-4488", "ED-2025-OS-0118"}
DOCKET = re.compile(r"\b[A-Z]{2,10}-\d{4}-(?:[A-Z]{1,6}-)?\d{4,5}\b")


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


def comments(offline, previous):
    key = os.getenv("REGULATIONS_API_KEY") or os.getenv("DATA_GOV_API_KEY")
    notices = read(DATA / "federal-register.json")
    catalog = {}
    for row in notices:
        for value in row["docketIds"]:
            for d in DOCKET.findall(value):
                catalog.setdefault(d, []).append(row["id"])
    for d in PILOT:
        catalog.setdefault(d, [])
    if not key and (not offline or not previous.get("checkedAt")):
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
    documents, selected, count = {}, {}, 0
    for docket in sorted(PILOT):
        for doc in pages(get, "documents", {"filter[docketId]": docket}):
            attr = doc["attributes"]
            if attr["docketId"] != docket:
                raise ValueError("Docket mismatch")
            documents[doc["id"]] = attr["objectId"]
            for hit in pages(get, "comments", {"filter[commentOnId]": attr["objectId"]}):
                count += 1
                cid = hit["id"]
                if not re.fullmatch("[A-Za-z0-9-]+", cid):
                    raise ValueError("Invalid comment ID")
                # Search results sometimes omit the submitter organization.
                details = get("comments/" + cid, {"include": "attachments"})
                info = details["data"]["attributes"]
                if details["data"]["id"] != cid or info.get("docketId", docket) != docket:
                    raise ValueError("Comment identity mismatch")
                organization = (info.get("organization") or "").strip()
                if not organization or re.search(r"@|^(individual|n/?a|self|none|anonymous)$", organization, re.I):
                    continue
                attachments = [a["id"] for a in details.get("included", []) if a["type"] == "attachments"]
                selected[cid] = dict(id=cid, organization=organization, date=info["postedDate"][:10], docket=docket,
                                     document=doc["id"], attachments=attachments,
                                     url="https://www.regulations.gov/comment/" + cid)
    if not documents or not all(any(k.startswith(d + "-") for k in documents) for d in PILOT):
        raise ValueError("Missing pilot docket")
    save(CACHE / "regulations" / "manifest.json", metadata)
    return dict(status="pilot", checkedAt=min(m["checkedAt"] for m in metadata), dockets=catalog,
                documents=documents, examined=count, records=list(selected.values()))

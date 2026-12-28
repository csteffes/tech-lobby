"""Published hearing volumes have their own IDs and may arrive long after a meeting."""
from __future__ import annotations

import hashlib
import json
import os
import re
import time
import xml.etree.ElementTree as ET
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit

if __package__:
    from .committee_meetings import TITLE
else:
    from committee_meetings import TITLE

BASE = "https://api.congress.gov/v3/hearing"


def inventory(src, congresses, headers):
    indexed = {}
    duplicates = 0
    for congress in congresses:
        offset, count = 0, None
        while count is None or offset < count:
            url = f"{BASE}/{congress}?offset={offset}&limit=250&format=json"
            result = src.json(f"volume-list/{congress}/{offset}", url, headers=headers)
            advertised = result["pagination"]["count"]
            if count is not None and advertised != count:
                raise ValueError("Hearing count changed during pagination")
            count = advertised
            rows = result["hearings"]
            if (not rows and offset < count) or offset + len(rows) > count:
                raise ValueError("Incomplete hearing volume page")
            for row in rows:
                chamber = row["chamber"].lower()
                jacket = str(row["jacketNumber"])
                path = f"{congress}/{chamber}/{jacket}"
                if (int(row["congress"]) != congress or not jacket.isdigit() or
                        chamber not in ("house", "senate", "nochamber", "joint") or
                        row["url"].split("?")[0] != f"{BASE}/{path}"):
                    raise ValueError("Unexpected congressional hearing identifier")
                # The same jacket can occur twice in one official listing. Only
                # accept byte-equivalent metadata, never conflicting revisions.
                if path in indexed:
                    if indexed[path] != row:
                        raise ValueError("Conflicting hearing volume metadata")
                    duplicates += 1
                indexed[path] = row
            offset += len(rows)
    if not indexed:
        raise ValueError("Empty congressional hearing inventory")
    return indexed, duplicates


def normalize(detail, path):
    congress, chamber, jacket = path.split("/")
    if (str(detail["congress"]) != congress or detail["chamber"].lower() != chamber or
            str(detail["jacketNumber"]) != jacket):
        raise ValueError("Hearing volume identifier mismatch")
    formats = {}
    for entry in detail.get("formats") or []:
        url = entry.get("url") or ""
        parsed = urlsplit(url)
        if (parsed.scheme == "https" and parsed.netloc in ("congress.gov", "www.congress.gov")
                and parsed.path.startswith(f"/{congress}/chrg/CHRG-{congress}")):
            if entry.get("type") in ("PDF", "Formatted Text"):
                formats[entry["type"]] = url
    meeting = detail.get("associatedMeeting") or {}
    # Never join on a title, a date, or an event number alone.
    ref = re.fullmatch(r"https://api\.congress\.gov/v3/committee-meeting/(\d+)/(house|senate|nochamber|joint)/(\d+)(?:\?format=json)?",
                       meeting.get("url") or "")
    event = None
    if ref and ref[1] == congress and ref[3] == str(meeting.get("eventId")):
        event = "-".join(ref.groups())
    return dict(id=path.replace("/", "-"), title=(detail.get("title") or "").strip(),
                chamber=detail["chamber"], congress=int(congress), jacket=jacket,
                committees=[c["name"] for c in detail.get("committees") or [] if c.get("name")],
                dates=sorted({d["date"] for d in detail.get("dates") or [] if d.get("date")}),
                pdf=formats.get("PDF"), text=formats.get("Formatted Text"), meeting=event)


# The House jacket is listed twice and the corresponding Congress.gov
# detail URL returns 404. Its published GovInfo package is independently
# identifiable. Do not construct arbitrary package IDs from jacket numbers.
SPECIAL_PATH = "119/house/64590"
PACKAGE = "CHRG-119hhrg64590"
MODS = f"https://www.govinfo.gov/metadata/pkg/{PACKAGE}/mods.xml"


def official_copy(src, name):
    root = ET.fromstring(src.read(name, MODS, "xml"))
    for field, value in (("accessId", PACKAGE), ("congress", "119"), ("chamber", "HOUSE"),
                         ("docClass", "HHRG"), ("heldDate", "2025-05-08")):
        if root.findtext(".//{*}" + field) != value:
            raise ValueError("Unexpected GovInfo hearing metadata")
    title = root.findtext("{*}titleInfo/{*}title")
    committee = root.findtext(".//{*}congCommittee/{*}name")
    urls = {r.text for r in root.findall(".//{*}url")}
    base = f"https://www.govinfo.gov/content/pkg/{PACKAGE}"
    pdf, text = f"{base}/pdf/{PACKAGE}.pdf", f"{base}/html/{PACKAGE}.htm"
    if not title or not committee or not {pdf, text} <= urls:
        raise ValueError("Incomplete GovInfo hearing package")
    return dict(id="119-house-64590", title=title, chamber="House", congress=119, jacket="64590",
                committees=[committee], dates=["2025-05-08"], pdf=pdf, text=text, meeting=None)


def fetch_volume(src, path, name, headers, reuse, saved_gpo):
    if src.offline and saved_gpo:
        return official_copy(src, name)
    try:
        detail = src.json(name, f"{BASE}/{path}?format=json", headers=headers, reuse=reuse)["hearing"]
    except ValueError as exc:
        if path != SPECIAL_PATH or str(exc) != f"Congress API check failed for {name} (HTTP 404)":
            raise
        return official_copy(src, name)
    return normalize(detail, path)


def collect_volumes(src, congresses, meetings, *, replay=None):
    key = os.getenv("CONGRESS_API_KEY") or os.getenv("DATA_GOV_API_KEY")
    if not key and not src.offline:
        raise ValueError("Congress key required for published hearings")
    headers = {"X-Api-Key": key} if key else {}
    indexed, duplicates = inventory(src, congresses, headers)
    results, incomplete = [], []
    # Limit both request starts and in-flight requests. Do not queue an
    # entire term after an early authorization or provider failure.
    queue = deque()
    fetched = 0

    def accept():
        path, name, future = queue.popleft()
        item = future.result()
        if replay is not None and src.used[name]["sha256"] != replay[name]["sha256"]:
            raise ValueError("Hearing volume differs from the checked source")
        if not item["title"] or not (item["pdf"] or item["text"]):
            incomplete.append(item["id"])
        elif TITLE.search(item["title"]) or item["meeting"] in meetings:
            results.append(item)
    with ThreadPoolExecutor(max_workers=3) as pool:
        for path, row in indexed.items():
            name = "volumes/" + path
            ref = src.cache / "refs" / (name + ".json")
            reuse = saved_gpo = False
            if ref.is_file():
                meta = json.loads(ref.read_bytes())
                blob = src.cache / "raw" / meta["sha256"]
                saved_gpo = path == SPECIAL_PATH and meta["url"] == MODS
                if (not saved_gpo and row.get("updateDate") and blob.is_file()
                        and hashlib.sha256(raw := blob.read_bytes()).hexdigest() == meta["sha256"]):
                    reuse = (json.loads(raw)["hearing"].get("updateDate") or "") >= row["updateDate"]
            if not src.offline and not reuse:
                time.sleep(0.9)
                fetched += 1
            queue.append((path, name, pool.submit(fetch_volume, src, path, name, headers, reuse, saved_gpo)))
            if len(queue) >= 3:
                accept()
        while queue:
            accept()
    print(f"Checked {len(indexed)} distinct hearing volumes, fetched {fetched}, "
          f"selected {len(results)}, incomplete {len(incomplete)}")
    return dict(checkedAt=src.checked("volume-list/"), indexed=len(indexed), duplicates=duplicates,
                incomplete=sorted(incomplete), volumes=sorted(results, key=lambda v: (v["dates"], v["id"]), reverse=True))

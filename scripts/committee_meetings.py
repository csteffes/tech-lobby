"""Committee testimony discovery, with direct source links and no inferred positions."""
from __future__ import annotations

import json
import os
import re
import time
from datetime import date

if __package__:
    from .congress_sources import as_of, slug_for
else:
    from congress_sources import as_of, slug_for

BASE = "https://api.congress.gov/v3/committee-meeting"
PILOT = [(119, "house", "119623"), (119, "house", "119640")]
TITLE = re.compile(r"artificial intelligence|\bAI\b|machine learning|advanced comput|semiconductor|deepfake|data center", re.I)


def normalize(record):
    chamber = record["chamber"].lower()
    event = str(record["eventId"])
    number = int(record["congress"])
    documents = []
    for item in (record.get("witnessDocuments") or []) + (record.get("meetingDocuments") or []):
        label = item.get("documentType", "")
        link = item.get("url", "")
        if not link.startswith("https://"):
            continue
        kind = {"Witness Statement": "statement", "Hearing: Transcript": "transcript"}.get(label, "supporting")
        # Stable House package links for the two checked pilot hearings.
        if number == 119 and chamber == "house" and event in {"119623", "119640"}:
            directory = {"119623":"SY/SY15/20261201", "119640":"ZS/ZS00/20261216"}[event]
            if link.split("/")[-1].startswith("HHRG-119-"):
                link = f"https://docs.house.gov/meetings/{directory}/{event}/" + link.split("/")[-1]
        documents.append(dict(label=label, url=link, kind=kind))
    related = (record.get("relatedItems") or {}).get("bills") or []
    bills = [slug_for(int(b.get("congress") or number), b["type"].lower() + str(b["number"]))
             for b in related if b.get("type") and b.get("number")]
    witnesses = [{k: w.get(k) for k in ("name", "position", "organization")}
                 for w in record.get("witnesses") or [] if w.get("name")]
    for witness in witnesses:
        # The witness statement's first page confirms the initial missing in the index.
        if (event == "119623" and witness["name"] == "Dr. Terence Tao" and
                witness["organization"] == "niversity of California at Los Angeles"):
            witness["organization"] = "University of California, Los Angeles"
    return dict(id=f"{number}-{chamber}-{event}", congress=number, chamber=record["chamber"], eventId=event,
                date=(record.get("date") or "")[:10], title=record.get("title") or "Committee meeting",
                status=record.get("meetingStatus"), type=record.get("type"), updated=record.get("updateDate"),
                committees=[c["systemCode"] for c in record.get("committees") or [] if c.get("systemCode")],
                url=(f"https://docs.house.gov/Committee/Calendar/ByEvent.aspx?EventID={event}" if chamber == "house" else
                     f"https://www.congress.gov/event/{number}th-congress/{chamber}-event/{event}"),
                bills=bills, witnesses=witnesses, documents=documents)


def needs_check(old, updated, checked, cutoff):
    if not old or updated and (old.get("updateDate") or "") < updated:
        return True
    if not old.get("date"):
        return False
    event = date.fromisoformat(old["date"][:10])
    return any((checked-event).days < gap <= (cutoff-event).days for gap in (7, 30, 90))


def collect_meetings(src, congresses, tracked, *, replay=None):
    key = os.getenv("CONGRESS_API_KEY") or os.getenv("DATA_GOV_API_KEY")
    # Without a registered key, the publicly documented demo key is limited to two fixed examples.
    headers = {"X-Api-Key": key or "DEMO_KEY"}
    indexed = dict.fromkeys(PILOT)
    inventory = bool(key) if replay is None else any(name.startswith("meeting-list/") for name in replay)
    if inventory:
        for congress in congresses:
            offset, total = 0, 1
            while offset < total:
                url = f"{BASE}/{congress}?offset={offset}&limit=250&format=json"
                listing = src.json(f"meeting-list/{congress}/{offset}", url, headers=headers)
                total = listing["pagination"]["count"]
                rows = listing["committeeMeetings"]
                for r in rows:
                    indexed[congress, r["chamber"].lower(), str(r["eventId"])] = r.get("updateDate")
                if not rows and offset < total:
                    raise ValueError("Congress committee pagination stalled")
                offset += len(rows)
            if sum(1 for c, _, _ in indexed if c == congress) != total:
                raise ValueError("Committee inventory changed during pagination")
    meetings = []
    pending = fresh = 0
    limit = int(os.getenv("CONGRESS_MEETING_BUDGET", "300"))
    for (congress, chamber, event), updated in indexed.items():
        name = f"meetings/{congress}/{chamber}/{event}"
        # A checked partial inventory can be replayed on a private host without
        # API credentials or extra cached pages from a later collection.
        if replay is not None and inventory and name not in replay:
            pending += 1
            continue
        ref = src.cache / "refs" / (name + ".json")
        previous = json.loads(ref.read_bytes()) if ref.exists() else None
        old = None
        if previous:
            saved = src.cache / "raw" / previous["sha256"]
            if saved.exists():
                old = json.loads(saved.read_bytes())["committeeMeeting"]
        revisit = not key or not old or needs_check(old, updated, date.fromisoformat(previous["checkedAt"][:10]), as_of())
        if key and not src.offline and revisit and fresh >= limit:
            pending += 1
            if not old:
                continue
            revisit = False
        if revisit and not src.offline:
            if key:
                time.sleep(0.85)  # Under Congress.gov's 5,000 calls/hour ceiling.
            fresh += 1
        url = f"{BASE}/{congress}/{chamber}/{event}?format=json"
        item = normalize(src.json(name, url, headers=headers, reuse=not revisit)["committeeMeeting"])
        if replay is not None and name in replay and replay[name]["sha256"] != src.used[name]["sha256"]:
            raise ValueError("Meeting details differ from the checked release")
        if item["id"] != f"{congress}-{chamber}-{event}":
            raise ValueError("Committee meeting returned an unexpected ID")
        if (congress, chamber, event) in PILOT or TITLE.search(item["title"]) or tracked.intersection(item["bills"]):
            meetings.append(item)
    return dict(coverage=("backfill" if pending else "inventory") if inventory else "pilot", pending=pending,
                indexed=len(indexed), checkedAt=src.checked("meeting-list/" if inventory else "meetings/"),
                meetings=sorted(meetings, key=lambda m: (m["date"], m["id"]), reverse=True))

"""Committee testimony discovery, with direct source links and no inferred positions."""
from __future__ import annotations

import hashlib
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
MAX_DETAIL_REQUESTS = 3500
PILOT = [(119, "house", "119623"), (119, "house", "119640")]
TITLE = re.compile(r"artificial intelligence|\bAI\b|machine learning|advanced comput|semiconductor|deepfake|data center", re.I)


# Alternate sources checked against the House package and the first page
# of each statement. Only replace an exact, known-broken Congress.gov link.
REPAIRS = {
    ("119-house-119189", "HHRG-119-IF03-Wstate-MuseW-20260429.pdf"):
        "https://docs.house.gov/meetings/IF/IF03/20260429/119189/HHRG-119-IF03-Wstate-MuseW-20260429.pdf",
    ("119-house-118560", "HHRG-119-IF14-Wstate-ParkerT-20250903.pdf"):
        "https://docs.house.gov/meetings/IF/IF14/20250903/118560/HHRG-119-IF14-Wstate-ParkerT-20250903.pdf",
    ("119-house-118560", "HHRG-119-IF14-Wstate-IbrahimA-20250903.pdf"):
        "https://energycommerce.house.gov/uploadedfiles/Testimony_Ibrahim_09_03_2025_HE_Hearing_e20926a6c6.pdf",
    # These Congress.gov URLs returned 200 with a PDF Content-Type but HTML bodies.
    ("119-house-119165", "HHRG-119-ZS00-Wstate-MahmoodY-20260416.pdf"):
        "https://docs.house.gov/meetings/ZS/ZS00/20260416/119165/HHRG-119-ZS00-Wstate-MahmoodY-20260416.pdf",
    ("119-house-118982", "HHRG-119-HM08-Wstate-MalchanoM-20260317.pdf"):
        "https://docs.house.gov/meetings/HM/HM08/20260317/118982/HHRG-119-HM08-Wstate-MalchanoM-20260317.pdf",
    ("119-house-118819", "HHRG-119-ED00-Wstate-FrazierK-20260114.pdf"):
        "https://docs.house.gov/meetings/ED/ED00/20260114/118819/HHRG-119-ED00-Wstate-FrazierK-20260114.pdf",
    ("119-house-118625", "HHRG-119-BA21-Wstate-LauC-20250918.pdf"):
        "https://docs.house.gov/meetings/BA/BA21/20250918/118625/HHRG-119-BA21-Wstate-LauC-20250918.pdf",
}

# Fill only missing affiliations, as listed at the hearing. The House calendar
# contains a typo in Alperovitch's surname. Preserve the original file URLs.
# https://chinaselectcommittee.house.gov/committee-activity/hearings/china-s-campaign-to-steal-america-s-ai-edge
# https://www.govinfo.gov/content/pkg/CHRG-119hhrg65790/html/CHRG-119hhrg65790.htm
REVIEWED_ROLES = {
    ("119-house-119165", "Mr. Dmitri Alperovitch"): ("Chairman", "Silverado Policy Accelerator"),
    ("119-house-119165", "Mr. Yusuf Mahmood"): ("Director of AI and Emerging Technology", "America First Policy Institute"),
    ("119-house-119165", "Mr. Kyle Chan"): ("Fellow", "John L. Thornton China Center at Brookings"),
    ("119-house-118980", "Dr. David Slykhuis"): ("Dean, Dewar College of Education and Human Services",
                                                "Valdosta State University, representing AACTE"),
}


def consolidate(meeting):
    """Keep panels separate, deduplicating repeated rows only within one event."""
    witnesses = {}
    for witness in meeting["witnesses"]:
        if meeting["id"] == "119-house-119165" and witness["name"] == "Mr. Dmitri Alperotvitch":
            witness = {**witness, "name": "Mr. Dmitri Alperovitch"}
        role = REVIEWED_ROLES.get((meeting["id"], witness["name"]))
        if role and not witness["position"] and not witness["organization"]:
            witness = {**witness, "position": role[0], "organization": role[1]}
        # The committee's five-person roster confirms both versions of Wright's name.
        # https://energycommerce.house.gov/calendar/eventsingle.aspx?EventID=21152
        if (meeting["id"] == "119-house-118560" and witness["name"] == "Dr. Vaile Wright"
                and witness["organization"] == "American Psychological Association"):
            witness = {**witness, "name": "Dr. C. Vaile Wright"}
        key = (witness["name"], witness["organization"], (witness["position"] or "").replace(".", ""))
        witnesses.setdefault(key, witness)
    docs = {}
    for doc in meeting["documents"]:
        url = doc["url"]
        filename = url.rsplit("/", 1)[-1]
        if url == f'https://www.congress.gov/119/meeting/house/{meeting["eventId"]}/witnesses/{filename}':
            url = REPAIRS.get((meeting["id"], filename), url)
        # A statement can also appear as a supporting document or biography.
        if url not in docs or docs[url]["kind"] == "supporting":
            docs[url] = {**doc, "url": url}
    return {**meeting, "documents": list(docs.values()), "witnesses": list(witnesses.values()),
            "committees": list(dict.fromkeys(meeting.get("committees", []))),
            "bills": list(dict.fromkeys(meeting["bills"]))}


def event_url(record, number, chamber, event):
    if chamber == "house":
        return f"https://docs.house.gov/Committee/Calendar/ByEvent.aspx?EventID={event}"
    if chamber == "nochamber":
        # NoChamber is an API lookup path, not a public event type. Prefer
        # Congress's own landing page and do not infer a chamber from a room.
        for video in record.get("videos") or []:
            url = video.get("url") or ""
            if re.fullmatch(rf"https://www\.congress\.gov/event/{number}th-[Cc]ongress/(?:joint|senate|house)-event/{event}", url):
                return url
        return "https://www.congress.gov/committee-schedule"
    return f"https://www.congress.gov/event/{number}th-congress/{chamber}-event/{event}"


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
    return consolidate(dict(id=f"{number}-{chamber}-{event}", congress=number, chamber=record["chamber"], eventId=event,
                date=(record.get("date") or "")[:10], title=record.get("title") or "Committee meeting",
                status=record.get("meetingStatus"), type=record.get("type"), updated=record.get("updateDate"),
                committees=[c["systemCode"] for c in record.get("committees") or [] if c.get("systemCode")],
                url=event_url(record, number, chamber, event),
                bills=bills, witnesses=witnesses, documents=documents))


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
    inventory = bool(key) if replay is None else any(name.startswith("meeting-list/") for name in replay)
    # Pilot IDs are examples, never evidence that a live inventory is complete.
    indexed = {} if inventory else dict.fromkeys(PILOT)
    if inventory:
        for congress in congresses:
            offset, total = 0, None
            while total is None or offset < total:
                url = f"{BASE}/{congress}?offset={offset}&limit=250&format=json"
                listing = src.json(f"meeting-list/{congress}/{offset}", url, headers=headers)
                reported = listing["pagination"]["count"]
                if total is not None and total != reported:
                    raise ValueError("Committee inventory changed during pagination")
                total = reported
                rows = listing["committeeMeetings"]
                for r in rows:
                    identity = congress, r["chamber"].lower(), str(r["eventId"])
                    if (identity in indexed or int(r["congress"]) != congress
                            or identity[1] not in ("house", "senate", "joint", "nochamber") or not identity[2].isdigit()):
                        raise ValueError("Duplicate or invalid committee event in the listing")
                    indexed[identity] = r.get("updateDate")
                if not rows and offset < total:
                    raise ValueError("Congress committee pagination stalled")
                offset += len(rows)
            if sum(1 for c, _, _ in indexed if c == congress) != total:
                raise ValueError("Committee inventory changed during pagination")
        if not indexed:
            raise ValueError("Empty Congress.gov committee inventory")
    meetings = []
    pending = fresh = failed = 0
    limit = min(MAX_DETAIL_REQUESTS, int(os.getenv("CONGRESS_MEETING_BUDGET", MAX_DETAIL_REQUESTS)))
    if limit < 1:
        raise ValueError("Expected a positive committee meeting request budget")
    for i, ((congress, chamber, event), updated) in enumerate(indexed.items(), 1):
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
            if saved.exists() and hashlib.sha256(raw := saved.read_bytes()).hexdigest() == previous["sha256"]:
                old = json.loads(raw)["committeeMeeting"]
        revisit = not key or not old or needs_check(old, updated, date.fromisoformat(previous["checkedAt"][:10]), as_of())
        if key and not src.offline and revisit and fresh >= limit:
            pending += 1
            continue
        if revisit and not src.offline:
            if key:
                time.sleep(0.85)  # Under Congress.gov's 5,000 calls/hour ceiling.
            fresh += 1
        url = f"{BASE}/{congress}/{chamber}/{event}?format=json"
        try:
            item = normalize(src.json(name, url, headers=headers, reuse=not revisit)["committeeMeeting"])
        except ValueError as exc:
            # Finish independent lookups after an isolated outage. A failed
            # detail invalidates this release, but its peers can be reused.
            if src.offline or not str(exc).startswith("Congress API check failed for ") or failed >= 5:
                raise
            failed += 1
            print(f"Could not check {name}", flush=True)
            continue
        if replay is not None and name in replay and replay[name]["sha256"] != src.used[name]["sha256"]:
            raise ValueError("Meeting details differ from the checked release")
        if item["id"] != f"{congress}-{chamber}-{event}":
            raise ValueError("Committee meeting returned an unexpected ID")
        if (congress, chamber, event) in PILOT or TITLE.search(item["title"]) or tracked.intersection(item["bills"]):
            meetings.append(item)
        if i % 250 == 0 or i == len(indexed):
            print(f"Committee meetings: {i}/{len(indexed)} indexed, {fresh} fetched, "
                  f"{pending} pending, {len(meetings)} selected", flush=True)
    if failed:
        raise ValueError(f"Failed to verify {failed} committee details. Retry with the saved cache.")
    return dict(coverage=("backfill" if pending else "inventory") if inventory else "pilot", pending=pending,
                indexed=len(indexed), checkedAt=src.checked("meeting-list/" if inventory else "meetings/"),
                meetings=sorted(meetings, key=lambda m: (m["date"], m["id"]), reverse=True))

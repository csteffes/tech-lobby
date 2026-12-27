"""Collect each published document, then filter locally and follow corrections."""
from __future__ import annotations

import calendar
import html
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from urllib.parse import urlencode

if __package__:
    from .congress_sources import Sources, as_of
else:
    from congress_sources import Sources, as_of

API = "https://www.federalregister.gov/api/v1/documents"
FIELDS = ("title", "type", "publication_date", "html_url", "agencies", "abstract", "document_number",
          "comments_close_on", "docket_ids", "regulation_id_numbers", "effective_on", "pdf_url",
          "action", "dates", "correction_of", "corrections")
TERM = re.compile(r"artificial intelligence|super intelligence|\bAI\b|machine learning|foundation models?|"
                  r"large language models?|deepfakes?|generative models?|chatbots?", re.I)
# Previously reviewed documents whose titles use adjacent terms and whose full texts discuss AI.
CONTEXT = {"2026-23529", "2026-04645", "2026-03065", "2026-01052", "2026-00789", "2025-21665",
           "2025-17651", "2025-14212", "2025-11170", "2025-00711"}
ADJACENT = re.compile(r"advanced computing|data cent(?:er|re)|integrated circuit|semiconductor|digital replica", re.I)
# The official notice controls over the impossible date returned by the API.
VERIFIED = {"2026-23539": ("2027-01-19", "2027-01-19T10:00:00-05:00",
                            "https://www.govinfo.gov/content/pkg/FR-2026-11-19/html/2026-23539.htm")}


def month_pages(src, first, last, reuse=False):
    conditions = [("per_page", 1000), ("order", "newest"), ("conditions[publication_date][gte]", first),
                  ("conditions[publication_date][lte]", last)] + [("fields[]", key) for key in FIELDS]
    rows = {}
    page = 1
    while True:
        url = API + ".json?" + urlencode(conditions + [("page", page)])
        key = f"register/month/{first:%Y-%m}/{last.day:02}-{page}"
        response = src.json(key, url, reuse=reuse)
        for doc in response["results"]:
            if not str(first) <= doc["publication_date"] <= str(last):
                raise ValueError(f"Federal Register date outside {first}–{last}")
            rows[doc["document_number"]] = doc
        if page >= (response.get("total_pages") or 1):
            if len(rows) != response["count"]:
                raise ValueError(f"Federal Register pagination mismatch in {first}")
            return list(rows.values())
        if not response["results"]:
            raise ValueError("Federal Register pagination stalled")
        page += 1


def event_kind(doc):
    text = (doc.get("action") or "") + " " + doc["title"]
    if doc.get("correction_of") or re.search(r"\bcorrection\b", text, re.I):
        return "correction"
    if re.search(r"withdraw(al|ing|n)?\b", text, re.I):
        return "withdrawal"
    if re.search(r"(extend|extension|reopen).*comment|comment.*(extend|extension|reopen)", text, re.I):
        return "extension"
    return doc["type"]


def normalize(doc, reason):
    number = doc["document_number"]
    due = doc.get("comments_close_on")
    due_time = None
    target = doc.get("pdf_url")
    if number in VERIFIED and due in ("2026-01-19", "2027-01-19"):
        due, due_time, target = VERIFIED[number]
    bad_deadline = due and due < doc["publication_date"]
    def doc_id(value):
        return value.get("document_number") if isinstance(value, dict) else value
    dockets = doc.get("docket_ids") or []
    return dict(id=number, title=doc["title"], type=doc["type"], date=doc["publication_date"],
                url=doc["html_url"], officialUrl=target, event=event_kind(doc), reason=reason,
                agencies=[a.get("name") or a["raw_name"] for a in doc.get("agencies") or [] if a.get("name") or a.get("raw_name")],
                abstract=(doc.get("abstract") or "")[:600], commentsClose=None if bad_deadline else due,
                deadlineTime=due_time, deadlineNeedsReview=bool(bad_deadline), dates=doc.get("dates"),
                docket=next(iter(dockets), None), docketIds=dockets, rins=doc.get("regulation_id_numbers") or [],
                effectiveOn=doc.get("effective_on"), correctionOf=doc_id(doc.get("correction_of")),
                corrections=[doc_id(x) for x in doc.get("corrections") or []])


def select(docs):
    records, leads = {}, []
    for doc in docs:
        number = doc["document_number"]
        title = html.unescape(doc["title"])
        summary = doc.get("abstract") or ""
        if TERM.search(title):
            records[number] = normalize(doc, "title")
        elif number in CONTEXT:
            records[number] = normalize(doc, "reviewed")
        elif TERM.search(summary) or ADJACENT.search(title):
            leads.append(normalize(doc, "abstract" if TERM.search(summary) else "context"))
    # Corrections and deadline extensions can use a different title. Only explicit
    # correction IDs or shared dockets/RINs qualify, never similarity alone.
    def identifiers(row):
        return set(row["rins"] + [s for s in row["docketIds"] if re.search(r"\d{3}", s)])
    identifiers_in_scope = {s for row in records.values() for s in identifiers(row)}
    for doc in docs:
        if doc["document_number"] in records or event_kind(doc) not in ("correction", "extension", "withdrawal"):
            continue
        row = normalize(doc, "related")
        if row["correctionOf"] in records or identifiers(row) & identifiers_in_scope:
            records[row["id"]] = row
    for row in records.values():
        if not row["commentsClose"]:
            continue
        successors = [other for other in records.values() if other["date"] > row["date"]
                      and (other["correctionOf"] == row["id"] or identifiers(row) & identifiers(other))
                      and (other["event"] == "withdrawal" or
                           (other["event"] in ("extension", "correction") and other["commentsClose"]))]
        if successors:
            latest = max(successors, key=lambda r: (r["date"], r["id"]))
            # Don't assume two documents sharing an identifier amend one another.
            row["relatedDeadlineNotice"] = latest["id"]
            row["deadlineNeedsReview"] = True
    return sorted(records.values(), key=lambda r: (r["date"], r["id"]), reverse=True), [
        r for r in leads if r["id"] not in records]


def collect_register(src: Sources):
    cutoff = as_of()
    windows = []
    day = date(2025, 1, 1)
    while day <= cutoff:
        last = min(cutoff, day.replace(day=calendar.monthrange(day.year, day.month)[1]))
        # Replay old months on the weekly reconciliation, current and prior months every run.
        windows.append((day, last, (cutoff - last).days > 31 and cutoff.weekday() != 6))
        day = last + timedelta(days=1)
    with ThreadPoolExecutor(max_workers=2) as pool:
        docs = [doc for month in pool.map(lambda args: month_pages(src, *args), windows) for doc in month]
    records, leads = select(docs)
    if not records or len(docs) != len({d["document_number"] for d in docs}):
        raise ValueError("Missing or duplicate Federal Register records")
    last_key = f"register/month/{cutoff:%Y-%m}/{cutoff.day:02}-1"
    stats = dict(checkedAt=src.used[last_key]["checkedAt"][:10], examined=len(docs), tracked=len(records),
                 through=max(d["publication_date"] for d in docs), review=len(leads),
                 unresolvedDeadlines=sum(r["deadlineNeedsReview"] for r in records))
    return records, leads, stats

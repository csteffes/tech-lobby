"""Index LegiScan state measures separately from lobbying and federal records."""
from __future__ import annotations

import argparse
import fcntl
import http.client
import json
import os
import re
import time
from collections import Counter
from datetime import date, datetime, timezone
from urllib.parse import urlencode

if __package__:
    from .source_io import CACHE, DATA, read, save, today
else:
    from source_io import CACHE, DATA, read, save, today


OUTPUT = DATA / "state-bills.json"
USAGE = CACHE / "legiscan" / "usage.json"
STATES = "AK AL AR AZ CA CO CT DC DE FL GA HI IA ID IL IN KS KY LA MA MD ME MI MN MO MS MT NC ND NE NH NJ NM NV NY OH OK OR PA RI SC SD TN TX UT VA VT WA WI WV WY".split()
SOURCE = "https://legiscan.com/legiscan"
LICENSE = "https://creativecommons.org/licenses/by/4.0/"
# LegiScan API v1.91, status table. Passage can refer to a resolution.
STATUSES = ("Pre-introduction", "Introduced", "Engrossed", "Enrolled", "Passed", "Vetoed", "Failed")
DAILY_LIMIT = 290
MONTHLY_LIMIT = 8990  # Leave headroom under the free Public API's 10,000 queries.
MAX_BYTES = 120_000_000
MATCH = re.compile(
    r"\b(?:artificial[- ]intelligence|machine[- ]learning|large[- ]language[- ]models?|"
    r"automated[- ]decision[- ]?making|deep[- ]?fakes?|generative[- ]AI|"
    r"(?-i:AI)[- ](?:chatbots?|companions?|systems?|developers?|models?|generated|tools?|"
    r"transparency|governance|regulation|safety|agents?|use|in|act))\b",
    re.I,
)


def reserve(path, day):
    """Charge before the request, including timeouts, independent of INPUT_AS_OF."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.with_suffix(".lock").open("w") as handle:
        fcntl.flock(handle, fcntl.LOCK_EX)
        counts = {k: v for k, v in read(path, {}).items() if k[:7] == day[:7]}
        if counts.get(day, 0) >= DAILY_LIMIT or sum(counts.values()) >= MONTHLY_LIMIT:
            raise ValueError("LegiScan query budget reached. Keep the previous snapshot.")
        counts[day] = counts.get(day, 0) + 1
        save(path, counts)


def request(key, operation, **params):
    for attempt in range(3):
        reserve(USAGE, datetime.now(timezone.utc).date().isoformat())
        try:
            return _send(key, operation, params)
        except (OSError, http.client.HTTPException):
            if attempt == 2:
                raise RuntimeError(f"LegiScan {operation} unavailable after three attempts.") from None
            time.sleep(2 ** attempt)


def _send(key, operation, params):
    # The provider requires key in the HTTPS request target. Never pass a URL
    # to a shell, follow redirects, cache raw responses, or echo vendor errors.
    conn = http.client.HTTPSConnection("api.legiscan.com", timeout=60)
    try:
        conn.request("GET", "/?" + urlencode(dict(op=operation, key=key, **params)),
                     headers={"User-Agent": "Lobbied.org public record research"})
        response = conn.getresponse()
        if response.status in (408, 500, 502, 503, 504):
            raise OSError("Temporary LegiScan outage")
        if response.status != 200:
            raise ValueError
        raw = response.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES or key.encode() in raw:
            raise ValueError
        result = json.loads(raw)
        if not isinstance(result, dict) or result.get("status") != "OK":
            raise ValueError
        return result
    except ValueError:
        raise RuntimeError(f"LegiScan {operation} failed. Check API access and quota.") from None
    finally:
        conn.close()
        time.sleep(0.6)  # Stay below the public API’s two requests per second.


def clean(value):
    return " ".join((value or "").split())


def excerpt(text, limit=600):
    if len(text) <= limit:
        return text
    hit = MATCH.search(text)
    start = max(0, min(len(text) - limit, hit.start() - 180)) if hit else 0
    return ("…" if start else "") + text[start:start + limit] + ("…" if start + limit < len(text) else "")


def measure(item, session):
    title = clean(item["title"])
    description = clean(item["description"])
    if not MATCH.search(title) and not MATCH.search(description):
        return None
    status = str(item["status"])
    if status not in {str(i) for i in range(len(STATUSES))}:
        raise ValueError("Unknown LegiScan bill status")
    day = item.get("last_action_date")
    if day in (None, "", "0000-00-00", "-1-11-30"):
        day = None
    else:
        day = date.fromisoformat(day).isoformat()
    return dict(id=str(int(item["bill_id"])), state=session["state"], sessionId=session["id"],
                number=clean(item["number"]), title=excerpt(title, 320), description=excerpt(description),
                url=item["url"], status=STATUSES[int(status)], lastActionDate=day,
                lastAction=clean(item.get("last_action")))


def screen(masterlist, session):
    if isinstance(masterlist, dict):
        header = masterlist.get("session")
        if header and str(header["session_id"]) != session["id"]:
            raise ValueError("LegiScan returned a different session")
        masterlist = [v for k, v in masterlist.items() if k != "session"]
    if not isinstance(masterlist, list):
        raise ValueError("Expected a LegiScan bill list")
    seen = set()
    records = []
    for item in masterlist:
        identity = int(item["bill_id"])
        if identity in seen or identity <= 0:
            raise ValueError("Invalid LegiScan bill ID")
        seen.add(identity)
        row = measure(item, session)
        if row:
            records.append(row)
    session["examined"] = len(seen)
    return records


def recent(path, seconds, key, fetch):
    """Reuse only screened public results, including retries after a failed release."""
    if not path:
        return fetch()
    prior = read(path)
    if prior and 0 <= time.time() - prior["checked"] < seconds:
        return prior["result"]
    payload = fetch()
    if key in json.dumps(payload, ensure_ascii=False):
        raise ValueError("Unexpected LegiScan credential in public data")
    save(path, {"checked": int(time.time()), "result": payload})
    return payload


def collect(key, as_of, cache=None, previous=None):
    sessions, records = [], []
    for state in STATES:
        def session_list():
            fields = ("session_id", "year_start", "year_end", "session_title")
            return [{k: x.get(k) for k in fields}
                    for x in request(key, "getSessionList", state=state)["sessions"]]
        candidates = recent(cache / (state + ".json") if cache else None, 86400, key, session_list)
        for item in candidates:
            start, end = int(item["year_start"]), int(item["year_end"])
            if end < as_of.year - 1 or start > as_of.year + 1:
                continue
            sessions.append(dict(id=str(int(item["session_id"])), state=state, yearStart=start,
                                 yearEnd=end, name=clean(item["session_title"])))
    if {s["state"] for s in sessions} != set(STATES) or len(sessions) + len(STATES) > DAILY_LIMIT:
        raise ValueError("LegiScan session coverage or volume changed")
    for session in sessions:
        def screen_session():
            payload = request(key, "getMasterList", id=session["id"])
            rows = screen(payload["masterlist"], session)
            return {"examined": session["examined"], "records": rows}
        path = cache / (session["id"] + ".json") if cache else None
        screened = recent(path, 3600, key, screen_session)
        session["examined"] = screened["examined"]
        records.extend(screened["records"])
    # Keep closed sessions searchable without charging for them again or
    # redating them on each national scan. A reopened session takes precedence.
    if previous and previous["mode"] == "api":
        active = {s["id"] for s in sessions}
        archive = {s["id"]: dict(s, archivedCheckedAt=s.get("archivedCheckedAt", previous["checkedAt"]))
                   for s in previous["sessions"] if s["yearEnd"] < as_of.year - 1 and s["id"] not in active}
        sessions.extend(archive.values())
        records.extend(r for r in previous["records"] if r["sessionId"] in archive)
    sessions.sort(key=lambda s: (s["state"], s["yearStart"], s["id"]))
    records.sort(key=lambda r: (r["state"], r["number"], r["id"]))
    records.sort(key=lambda r: r["lastActionDate"] or "", reverse=True)
    return dict(mode="api", checkedAt=as_of.isoformat(), source=SOURCE, license=LICENSE,
                attribution="LegiScan LLC, CC BY 4.0. Filtered by title and description, with excerpts and status labels.",
                jurisdictions=STATES, sessions=sessions, records=records)


def validate(snapshot, previous=None):
    """Reject incomplete updates before atomically replacing the previous snapshot."""
    day = date.fromisoformat(snapshot["checkedAt"])
    api = snapshot["mode"] == "api"
    states, rows = snapshot["jurisdictions"], snapshot["records"]
    if (snapshot["mode"] not in ("pilot", "api") or not rows or not set(states) <= set(STATES)
            or snapshot["source"] != SOURCE or snapshot["license"] != LICENSE or not snapshot["attribution"]):
        raise ValueError("Invalid state bill coverage")
    sessions = {s["id"]: s for s in snapshot["sessions"]}
    if len(sessions) != len(snapshot["sessions"]) or sorted({s["state"] for s in sessions.values()}) != states:
        raise ValueError("Invalid LegiScan session inventory")
    examined = Counter()
    archived = set()
    matches = Counter()
    ids = set()
    for row in rows:
        sid = row["sessionId"]
        state = row["state"]
        if (sid not in sessions or sessions[sid]["state"] != state or row["id"] in ids or not row["id"]
                or not row["number"] or not (row["title"] or row["description"])
                or row["status"] not in STATUSES
                or not re.fullmatch(rf"https://legiscan\.com/{state}/bill/[\w./%-]+", row["url"])
                or ".." in row["url"]):
            raise ValueError("Invalid state bill or source link")
        if row["lastActionDate"]:
            date.fromisoformat(row["lastActionDate"])
        if api and not (MATCH.search(row["title"]) or MATCH.search(row["description"])):
            raise ValueError("Missing state bill match evidence")
        ids.add(row["id"])
        matches[sid] += 1
    for sid, session in sessions.items():
        if not session["name"] or session["yearStart"] > session["yearEnd"] or session["examined"] < matches[sid]:
            raise ValueError("Invalid state bill session")
        if "archivedCheckedAt" in session:
            checked = date.fromisoformat(session["archivedCheckedAt"])
            if not api or session["yearEnd"] >= day.year - 1 or checked > day or session["yearEnd"] < checked.year - 1:
                raise ValueError("Invalid archived session check date")
            archived.add(sid)
            continue
        if api and session["yearEnd"] < day.year - 1:
            raise ValueError("Missing archived session check date")
        examined[session["state"]] += session["examined"]
    current_matches = sum(n for sid, n in matches.items() if sid not in archived)
    if api and (states != STATES or any(examined[state] < 1 for state in STATES) or current_matches < 100):
        raise ValueError("Insufficient national coverage")
    if previous:
        if previous["checkedAt"] > snapshot["checkedAt"]:
            raise ValueError("State bill check date regressed")
        if previous["mode"] == "api":
            prior = Counter(r["sessionId"] for r in previous["records"])
            if ({r["id"]: r for r in previous["records"] if r["sessionId"] in archived} !=
                    {r["id"]: r for r in rows if r["sessionId"] in archived}):
                raise ValueError("Archived LegiScan records changed")
            for s in previous["sessions"]:
                sid = s["id"]
                if sid in archived:
                    if sessions[sid] != dict(s, archivedCheckedAt=s.get("archivedCheckedAt", previous["checkedAt"])):
                        raise ValueError("Archived LegiScan session changed")
                    continue
                if (not api or sid not in sessions or sessions[sid]["state"] != s["state"]
                        or sessions[sid]["examined"] < 0.95 * s["examined"]
                        or (prior[sid] >= 10 and matches[sid] < 0.8 * prior[sid])):
                    raise ValueError("State bill coverage fell. Review the earlier snapshot.")


def refresh(path, key, offline=False):
    previous = read(path)
    if offline or not key:
        if previous is None:
            raise ValueError("LegiScan unconfigured. No state bill snapshot available.")
        validate(previous)
        print("Retained state bill snapshot checked", previous["checkedAt"], "(offline)" if offline else "(no API key)")
        return
    day = today()
    # A full archive run may follow an earlier, successful national import.
    # Don't spend the last requests on a repeat scan that cannot finish.
    stamp = day.isoformat()
    if (previous and previous.get("mode") == "api" and previous.get("checkedAt") == stamp
            and day == datetime.now(timezone.utc).date()
            and read(USAGE, {}).get(stamp, 0) + sum("archivedCheckedAt" not in s for s in previous["sessions"]) > DAILY_LIMIT):
        validate(previous)
        print("LegiScan: reused a verified national scan from", stamp, "within the daily request limit")
        return
    snapshot = collect(key, day, USAGE.parent / "screened", previous=previous)
    validate(snapshot, previous)
    if key in json.dumps(snapshot):
        raise ValueError("Unexpected credential in LegiScan output")
    save(path, snapshot)
    print("LegiScan:", len(snapshot["sessions"]), "sessions,", len(snapshot["records"]), "matches")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--offline", action="store_true")
    args = parser.parse_args()
    refresh(OUTPUT, os.environ.get("LEGISCAN_API_KEY", "").strip(), args.offline)

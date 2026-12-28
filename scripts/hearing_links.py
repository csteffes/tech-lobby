"""Check primary testimony links and identify hearings awaiting committee research."""
from __future__ import annotations

import argparse
import datetime as dt
import http.client
import json
import os
import time
import urllib.error
import urllib.request
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlsplit

DATA = Path(__file__).resolve().parents[1] / "data"


def official(url):
    parsed = urlsplit(url)
    return (parsed.scheme == "https" and parsed.netloc == parsed.hostname
            and any(parsed.hostname == domain or parsed.hostname.endswith("." + domain)
                    for domain in ("house.gov", "senate.gov", "govinfo.gov", "congress.gov")))


class OfficialRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not official(newurl):
            raise ValueError("Off-site redirect")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def validate_panels(meetings, supplement):
    """The hand-reviewed list supplements missing panels only, with explicit attribution."""
    events = {m["id"]: m for m in meetings}
    panels = {}
    for row in supplement["panels"]:
        key = row["id"]
        m = events.get(key)
        if (key in panels or not m or m["chamber"] not in ("Senate", "NoChamber", "House")
                or m["date"] != row["date"] or row["committee"] not in m["committees"]
                or not official(row["source"]) or m["witnesses"]):
            raise ValueError(f"Check the event and reviewed panel for {key}")
        names = set()
        for witness in row["witnesses"]:
            name = witness["name"].strip().casefold()
            if not name or name in names or (witness["url"] and not official(witness["url"])):
                raise ValueError(f"Check duplicate or unverified testimony on {key}")
            names.add(name)
        panels[key] = row
    return panels


def missing_panels(meetings, panels, today):
    for m in meetings:
        if (m["id"] in panels or m["witnesses"] or not m["date"] or
                any(word in (m["status"] or "").lower() for word in ("cancel", "postpon"))):
            continue
        hearing = "hearing" in (m["type"] or "").lower() or m["title"].lower().startswith("hearings to examine")
        if hearing and (today - dt.date.fromisoformat(m["date"])).days >= 7:
            yield m["id"]


def links(meetings, volumes, panels):
    for m in meetings:
        if m["chamber"] == "House":
            yield m["url"], "calendar"
        for doc in m["documents"]:
            if doc["kind"] in ("transcript", "statement"):
                yield doc["url"], doc["kind"]
    for v in volumes:
        if v["text"]:
            yield v["text"], "text"
        if v["pdf"]:
            yield v["pdf"], "publication"
    for p in panels.values():
        yield p["source"], "program"
        for w in p["witnesses"]:
            if w["url"]:
                yield w["url"], "statement"


def probe(opener, url, kind):
    if not official(url):
        return "check domain"
    pdf = kind in ("statement", "transcript", "publication")
    headers = {"User-Agent": "Lobbied.org/1.0 (public hearing source check)"}
    if pdf or kind == "text":
        headers["Range"] = "bytes=0-8191"
    try:
        with opener.open(urllib.request.Request(url, headers=headers), timeout=40) as response:
            head = response.read(8192)
            if pdf:
                return "ok" if b"%PDF-" in head[:1024] else "check PDF"
            if not head or b"page not found" in head.lower() or b"access denied" in head.lower():
                return "check page"
            return "ok" if "html" in response.headers.get_content_type() else "check type"
    except urllib.error.HTTPError as err:
        return str(err.code)
    except (ValueError, OSError, http.client.HTTPException) as err:
        return type(err).__name__


TRANSIENT = {"408", "500", "502", "503", "504", "TimeoutError", "URLError",
             "IncompleteRead", "RemoteDisconnected", "ConnectionResetError"}


def inspect_host(items):
    """Keep each host sequential. Retry transient errors, never a throttle or access denial."""
    opener = urllib.request.build_opener(OfficialRedirects())
    results = []
    consecutive = 0
    for url, kind in items:
        if consecutive >= 3:
            results.append((url, kind, "deferred"))
            continue
        for wait in (.5, 3, 12):
            time.sleep(wait)
            status = probe(opener, url, kind)
            if status not in TRANSIENT:
                break
        results.append((url, kind, status))
        if status == "429":
            consecutive = 3
        elif status in TRANSIENT or status in ("401", "403"):
            consecutive += 1
        else:
            consecutive = 0
    return results


def check_links(targets):
    by_host = defaultdict(list)
    for url, kind in targets.items():
        by_host[urlsplit(url).hostname].append((url, kind))
    # One request in flight per host, at most three across providers.
    with ThreadPoolExecutor(max_workers=3) as pool:
        for group in pool.map(inspect_host, sorted(by_host.values(), key=len, reverse=True)):
            yield from group


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--links", action="store_true", help="Request a small sample of each linked document")
    args = parser.parse_args()
    meetings = json.loads((DATA / "committee-meetings.json").read_bytes())["meetings"]
    volumes = json.loads((DATA / "printed-hearings.json").read_bytes())["volumes"]
    supplement = json.loads((DATA / "committee-witnesses.json").read_bytes())
    panels = validate_panels(meetings, supplement)
    missing = list(missing_panels(meetings, panels, dt.datetime.now(dt.timezone.utc).date()))
    targets = dict(links(meetings, volumes, panels))
    print(f"{len(panels)} reviewed programs and {len(targets)} distinct links.")
    notes = []
    if missing:
        notes.append("Check the committee programs for these events without witness lists. " + ", ".join(missing))
    if args.links:
        result = Counter()
        for url, kind, status in check_links(targets):
            result[kind, status] += 1
            if status not in ("ok", "deferred"):
                notes.append(f"Check {kind} ({status}) {url}")
        for (kind, status), count in sorted(result.items()):
            print(f"{kind} {status} {count}")
            if status == "deferred":
                notes.append(f"{count} {kind} checks deferred after repeated provider errors or throttling.")
    if notes:
        for note in notes:
            print("::warning::" + note)
        if os.getenv("GITHUB_STEP_SUMMARY"):
            with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as out:
                out.writelines("- " + note + "\n" for note in notes)
    # An inaccessible URL is a review signal. Do not remove a valid record.
    if args.links and sum(count for (_, status), count in result.items() if status == "ok") != len(targets):
        raise SystemExit("Incomplete document check. Review failures and deferred links before marking this run complete.")


if __name__ == "__main__":
    main()

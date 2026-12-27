"""Official LDA API and House bulk downloads. All caches are private build inputs."""
from __future__ import annotations

import hashlib
from http.client import HTTPException
import sqlite3
import io
import json
import os
import tempfile
import time
import urllib.parse
import urllib.request
import zipfile
from datetime import datetime, timezone, timedelta
from pathlib import Path

if __package__:
    from .source_io import api_failure, check_api_url, reject_key_echo
else:
    from source_io import api_failure, check_api_url, reject_key_echo

BASE = "https://lda.gov/api/v1/filings/"
CONTRIBUTIONS = "https://lda.gov/api/v1/contributions/"
HOUSE = "https://disclosurespreview.house.gov/data/LD/"
API_KEY = os.environ.get("LDA_API_KEY")
MIN_INTERVAL = 0.61 if API_KEY else 4.15
UA = "Lobbied.org (public disclosure research)"
CACHE = Path(os.getenv("LDA_CACHE", Path(__file__).resolve().parents[1] / ".cache" / "lda"))
API = CACHE / "api"



def now():
    return datetime.now(timezone.utc).isoformat()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def atomic(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        f.write(data if isinstance(data, bytes) else data.encode())
    os.replace(f.name, path)


def save(path, data):
    atomic(path, json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")


def reserve_request():
    """Coordinate all LDA collectors on one workstation/runner."""
    CACHE.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(CACHE / "requests.sqlite", timeout=60)
    try:
        with db:
            db.execute("CREATE TABLE IF NOT EXISTS rate (id INTEGER PRIMARY KEY, reserved REAL)")
            db.execute("BEGIN IMMEDIATE")
            last = db.execute("SELECT reserved FROM rate WHERE id = 1").fetchone()
            slot = max(time.time(), last[0] + MIN_INTERVAL if last else 0)
            db.execute("INSERT OR REPLACE INTO rate VALUES (1, ?)", (slot,))
    finally:
        db.close()
    time.sleep(max(0, slot - time.time()))


def request(url, api=False, etag=None):
    headers = {"User-Agent": UA}
    if api:
        check_api_url(url, "https://lda.gov/api/", API_KEY)
        headers["Accept"] = "application/json"
    if etag:
        headers["If-None-Match"] = etag
    for attempt in range(5):
        if api:
            reserve_request()
        try:
            req = urllib.request.Request(url)
            for name, value in headers.items():
                req.add_unredirected_header(name, value)
            if api and API_KEY:
                req.add_unredirected_header("Authorization", f"Token {API_KEY}")
            with urllib.request.urlopen(req, timeout=120) as reply:
                data = reply.read()
                if not data:
                    raise ValueError(f"Empty response from {url}")
                if api:
                    reject_key_echo(data, API_KEY)
                return data, None if api else reply.headers.get("ETag")
        except (OSError, HTTPException) as err:
            status = getattr(err, "code", 0)
            if status == 304 and etag:
                return None, etag
            retry = getattr(err, "headers", {}) or {}
            seconds = retry.get("Retry-After", "")
            delay = int(seconds) if seconds.isdecimal() else (65 if status == 429 else 2 ** (attempt + 1))
            if attempt == 4 or delay > 300 or (status and status != 429 and status < 500):
                if api and API_KEY:
                    raise api_failure("LDA.gov", err) from None
                raise
            time.sleep(delay + 1)


def archives(names, offline, optional=(), *, published=None):
    """Check every file. Only a manifest omission may use a published LD-2 pin."""
    path = CACHE / "LdSearchPastFilings.json"
    manifest = path.read_bytes() if offline else request(HOUSE + path.name)[0]
    available = {r["file"]: r["name"] for r in json.loads(manifest)}
    names = [*names, *(n for n in optional if n in available and n not in names)]
    missing = set(names) - available.keys()
    published = published or {}
    for name in sorted(missing):
        pin = published.get(name)
        if (not pin or pin["archive"] != HOUSE + name or not (CACHE / name).is_file()):
            raise ValueError(f"Missing House archive with no verified local copy: {name}")
    if not offline:
        atomic(path, manifest)
    index_path = CACHE / "archives.json"
    index = json.loads(index_path.read_text()) if index_path.exists() else {}
    for name in names:
        file = CACHE / name
        # A new runner may have only the private ZIP. The previous public
        # release is authoritative for its identity, count and last check.
        pin = published.get(name) if name in missing else None
        original = pin or index.get(name, {})
        etag = original.get("etag") if file.exists() else None
        data = None
        if not offline and not pin:
            data, etag = request(HOUSE + name, etag=etag)
        payload = data or file.read_bytes()
        checksum = digest(payload)
        if not data and (original.get("sha256") != checksum or not original.get("checkedAt")):
            raise ValueError(f"House checksum mismatch: {name}")
        with zipfile.ZipFile(io.BytesIO(payload)) as archive:
            members = archive.namelist()
            if not members or len(set(members)) != len(members) or any(not n.endswith(".xml") for n in members):
                raise ValueError(f"Invalid House ZIP: {name}")
            if pin and (pin["forms"] != len(members) or archive.testzip() is not None):
                raise ValueError(f"Invalid published House archive: {name}")
        if data:
            obj = CACHE / "objects" / (checksum + ".zip")
            if not obj.exists() or digest(obj.read_bytes()) != checksum:
                atomic(obj, data)
            if not file.exists() or not file.samefile(obj):
                link = file.with_suffix(".part")
                link.unlink(missing_ok=True)
                os.link(obj, link)
                os.replace(link, file)
        index[name] = dict(sha256=checksum, etag=etag, count=len(members),
                           checkedAt=original["checkedAt"] if offline or pin else now(),
                           label=available.get(name, name), url=HOUSE + name)
        if pin:
            index[name]["fallback"] = "missing-from-house-manifest"
            print(f"Using verified {name} last checked {pin['checkedAt']} (missing from House manifest)", flush=True)
        if not offline:
            save(index_path, index)
    return {n: index[n] for n in names}


def query(params, *, refresh=False, endpoint=BASE, offline=False):
    """Read all pages and validate count, unique IDs and page termination."""
    results = {}
    expected = None
    page = 1
    while True:
        url = endpoint + "?" + urllib.parse.urlencode(sorted({**params, "page": page, "page_size": 25}.items()))
        check_api_url(url, "https://lda.gov/api/", API_KEY)
        file = API / (digest(url.encode()) + ".json")
        if offline or (not refresh and file.exists()):
            record = json.loads(file.read_text())
            reject_key_echo(record, API_KEY)
            if record["url"] != url:
                raise ValueError("Cache key mismatch")
            data = record["data"]
        else:
            data = json.loads(request(url, api=True)[0])
            reject_key_echo(data, API_KEY)
            record = {"data": data, "url": url, "retrievedAt": now()}
            save(file, record)
        if expected is None:
            expected = data["count"]
        batch = data["results"]
        if expected != data["count"] or (not batch and data["next"]):
            raise ValueError(f"Changing or incomplete LDA pages: {url}")
        for row in batch:
            uid = row["filing_uuid"]
            if not uid or uid in results:
                raise ValueError(f"Duplicate or absent filing UUID on {url}")
            results[uid] = row
        if not data["next"]:
            if len(results) != expected:
                raise ValueError(f"Expected {expected} LDA filings, got {len(results)}")
            return list(results.values())
        if len(results) >= expected:
            raise ValueError(f"Unexpected page after final record on {url}")
        page += 1


def posted(after, before, **options):
    """A date-only upper bound is midnight. Add one day to cover the final day."""
    return query({"filing_dt_posted_after": after.isoformat(),
                  "filing_dt_posted_before": (before + timedelta(days=1)).isoformat()}, **options)

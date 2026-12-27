"""Validated source snapshots shared by legislation, hearings and rulemaking."""
from __future__ import annotations

import hashlib
import http.client
import io
import json
import os
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
CACHE = Path(os.environ.get("CONGRESS_CACHE", ROOT / ".cache" / "congress"))
UA = {"User-Agent": "Lobbied.org/1.0 (public records research)"}
TYPES = ("hr", "s", "hjres", "sjres", "hconres", "sconres", "hres", "sres")
GPO = "https://www.govinfo.gov/bulkdata"
EASTERN = ZoneInfo("America/New_York")
FIRST_CONGRESS = 119


def as_of() -> date:
    return date.fromisoformat(os.environ["INPUT_AS_OF"]) if os.getenv("INPUT_AS_OF") else datetime.now(timezone.utc).date()


def current_congress(instant: datetime) -> int:
    local = instant.astimezone(EASTERN)
    year = local.year - (local.year % 2 == 0)
    if local < datetime(year, 1, 3, 12, tzinfo=EASTERN):
        year -= 2
    return (year - 1789) // 2 + 1


def active_congresses() -> list[int]:
    cutoff = min(datetime.now(timezone.utc), datetime.combine(as_of(), datetime.max.time(), EASTERN))
    return list(range(FIRST_CONGRESS, current_congress(cutoff) + 1))


def start_year(congress: int) -> int:
    return 1789 + 2 * (congress - 1)


def slug_for(congress: int, citation: str) -> str:
    # The original public URLs remain permanently bound to the 119th.
    return citation if congress == FIRST_CONGRESS else f"{congress}-{citation}"


def atomic(path: Path, content: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        tmp.write(content)
    if path.parent == DATA:
        Path(tmp.name).chmod(0o644)
    Path(tmp.name).replace(path)


def save(path: Path, obj, *, pretty=False) -> None:
    atomic(path, json.dumps(obj, ensure_ascii=False, indent=2 if pretty else None).encode())


class UnsafeResponse(ValueError):
    """A credential must never enter a source file or manifest."""


def check_credentials(api_key, meta, raw):
    # The raw body is archived privately, while response validators and links
    # are published. Check both, including escaped strings in JSON documents.
    if api_key and (api_key.encode() in raw or api_key in json.dumps(meta) or
                    api_key in json.dumps(json.loads(raw), ensure_ascii=False)):
        raise UnsafeResponse("Congress API reflected a credential")


class Sources:
    """Cache immutable bytes by digest, then point a logical page at the last verified object."""

    def __init__(self, offline=False, cache=CACHE):
        self.offline, self.cache = offline, cache
        self.used = {}

    def read(self, key: str, url: str, kind="json", *, headers=None, reuse=False) -> bytes:
        params = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query, keep_blank_values=True)
        if any(name.lower().replace("-", "_") in ("api_key", "x_api_key") for name in params):
            raise ValueError("Supply API keys as request headers")
        api_key = next((v for k, v in (headers or {}).items() if k.lower() == "x-api-key"), None)
        if api_key and (not url.startswith("https://api.congress.gov/") or kind != "json"
                        or api_key in key or api_key in urllib.parse.unquote(url)):
            raise ValueError("Unsafe Congress API request")
        try:
            return self._read(key, url, kind, headers, reuse, api_key)
        except (OSError, EOFError, http.client.HTTPException, ValueError) as exc:
            if not api_key:
                raise
            # Provider errors and malformed headers can contain reflected keys.
            status = f" (HTTP {exc.code})" if isinstance(exc, urllib.error.HTTPError) else ""
            raise ValueError(f"Congress API check failed for {key}{status}") from None

    def _read(self, key, url, kind, headers, reuse, api_key):
        ref = self.cache / "refs" / (key + ".json")
        meta = json.loads(ref.read_text()) if ref.exists() else None
        if meta and meta["url"] != url:
            meta = None
        if meta:
            path = self.cache / "raw" / meta["sha256"]
            cached = path.read_bytes() if path.is_file() else None
            if cached is None or hashlib.sha256(cached).hexdigest() != meta["sha256"]:
                meta = None
            else:
                check_credentials(api_key, meta, cached)
        if self.offline or reuse or key in self.used:
            if meta:
                self.used[key] = meta
                return cached
            if self.offline:
                raise ValueError(f"Missing or corrupt archive for {key}")
        cached = None  # Avoid holding old GovInfo ZIPs in memory during revalidation.
        request_headers = UA.copy()
        if kind == "json":
            request_headers["Accept"] = "application/json"
        if meta:
            if meta.get("etag"):
                request_headers["If-None-Match"] = meta["etag"]
            elif meta.get("modified"):
                request_headers["If-Modified-Since"] = meta["modified"]
        for attempt in range(4):
            try:
                request = urllib.request.Request(url, headers=request_headers)
                for name, value in (headers or {}).items():
                    request.add_unredirected_header(name, value)
                with urllib.request.urlopen(request, timeout=180) as response:
                    if api_key and response.geturl() != url:
                        raise UnsafeResponse("Unexpected Congress API redirect")
                    raw = response.read()
                    mime = response.headers.get_content_type()
                    if not raw or (kind != "html" and mime == "text/html"):
                        raise ValueError(f"Unexpected {mime} for {key}")
                    if kind == "zip":
                        with zipfile.ZipFile(io.BytesIO(raw)) as z:
                            if not z.namelist() or z.testzip():
                                raise ValueError(f"Bad ZIP {key}")
                    elif kind == "xml":
                        if ET.fromstring(raw).tag.lower().endswith("html"):
                            raise ValueError(f"HTML instead of XML for {key}")
                    elif kind == "json" and not api_key:
                        json.loads(raw)
                    digest = hashlib.sha256(raw).hexdigest()
                    candidate = dict(url=url, sha256=digest, bytes=len(raw), modified=response.headers.get("Last-Modified"),
                                     etag=response.headers.get("ETag"), mime=mime)
                    check_credentials(api_key, candidate, raw)
                    path = self.cache / "raw" / digest
                    if not path.exists() or hashlib.sha256(path.read_bytes()).hexdigest() != digest:
                        atomic(path, raw)
                    meta = candidate
                break
            except UnsafeResponse:
                raise
            except urllib.error.HTTPError as exc:
                if exc.code == 304 and meta:
                    raw = path.read_bytes()
                    break
                if exc.code not in (429, 500, 502, 503, 504) or attempt == 3:
                    raise
                time.sleep(min(90, int(exc.headers.get("Retry-After") or 2 ** attempt)))
            except (OSError, EOFError, http.client.HTTPException, zipfile.BadZipFile, ValueError, ET.ParseError):
                # IncompleteRead isn't an OSError. GovInfo rebuilds ZIPs in place,
                # so retry the entire file rather than joining different versions.
                if attempt == 3:
                    raise
                time.sleep(2 ** attempt)
        meta["checkedAt"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
        save(ref, meta)
        self.used[key] = meta
        return raw

    def json(self, *args, **kwargs):
        return json.loads(self.read(*args, **kwargs))

    def checked(self, prefix="") -> str:
        return min(record["checkedAt"][:10] for key, record in self.used.copy().items() if key.startswith(prefix))


def inventory(src: Sources, congresses: list[int], collection: str) -> list[tuple]:
    # Discover available kinds and sessions; the first release often lacks a type or an entire session.
    def folders(part):
        key = f"{collection}/{part}"
        files = src.json(key, f"{GPO}/json/{key}")["files"]
        return {f["name"] for f in files if f["folder"]}

    rows = []
    for congress in congresses:
        try:
            sessions = folders(str(congress)) if collection == "BILLS" else {None}
            for session in sorted(sessions):
                if session and session not in ("1", "2"):
                    continue
                part = str(congress) + ("/" + session if session else "")
                kinds = folders(part)
                if congress == FIRST_CONGRESS and not kinds.issuperset(TYPES):
                    raise ValueError(f"Incomplete {collection} inventory {part}")
                for kind in TYPES:
                    if kind not in kinds:
                        continue
                    name = f"{collection}-{part.replace('/', '-')}-{kind}.zip"
                    key = f"{collection}/{part}/{kind}/{name}"
                    rows.append((congress, session, kind, key, f"{GPO}/{key}"))
        except urllib.error.HTTPError as exc:
            if exc.code != 404 or congress == FIRST_CONGRESS:
                raise
    if not rows:
        raise ValueError(f"No {collection} inventory")
    return rows


def archives(src: Sources, congresses: list[int], collection: str):
    rows = inventory(src, congresses, collection)
    def fetch(row):
        src.read(row[3], row[4], "zip")
        return row
    with ThreadPoolExecutor(max_workers=3) as pool:
        for congress, session, kind, key, _ in pool.map(fetch, rows):
            with zipfile.ZipFile(src.cache / "raw" / src.used[key]["sha256"]) as z:
                yield congress, session, kind, z

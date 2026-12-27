"""Verified, cycle-scoped FEC sources. Raw reports and API pages stay in private storage."""

from __future__ import annotations

import hashlib
import http.client
import io
import json
import os
import re
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from functools import lru_cache
from pathlib import Path

if __package__:
    from .source_io import api_failure, check_api_url, reject_key_echo
else:
    from source_io import api_failure, check_api_url, reject_key_echo

BULK = "https://www.fec.gov/files/bulk-downloads/"
API = "https://api.open.fec.gov/v1/"


def as_of():
    return date.fromisoformat(os.environ["INPUT_AS_OF"]) if "INPUT_AS_OF" in os.environ else datetime.now(timezone.utc).date()


def cycle_dates(cycle):
    if cycle < 2016 or cycle % 2:
        raise ValueError("Use an even FEC cycle ending year, 2016 or later")
    return f"{cycle - 1}-01-01", f"{cycle}-12-31"


def download_list(cycle):
    cycle_dates(cycle)
    return [f"{stem}{cycle % 100:02}.zip" for stem in ("cm", "cn", "ccl", "webk", "pas2", "oth", "indiv")] + [
        f"independent_expenditure_{cycle}.csv"]


def write_json(path, obj, indent=2):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False, mode="w") as handle:
        temp = Path(handle.name)
        try:
            json.dump(obj, handle, indent=indent, ensure_ascii=False, allow_nan=False)
            handle.write("\n")
        except BaseException:
            temp.unlink(missing_ok=True)
            raise
    temp.replace(path)


def request(url, headers=None, method="GET"):
    parts = urllib.parse.urlsplit(url)
    if parts.scheme != "https" or parts.hostname not in (
            "www.fec.gov", "api.open.fec.gov", "lda.gov", "disclosurespreview.house.gov"
    ) and not (parts.hostname or "").endswith(".s3-us-gov-west-1.amazonaws.com"):
        raise ValueError("Unexpected source host")
    secret = next((value for name, value in (headers or {}).items()
                   if value and name.lower() in ("x-api-key", "authorization")), None)
    if secret:
        check_api_url(url, API, secret)
    for attempt in range(5):
        try:
            req = urllib.request.Request(url, method=method)
            for name, value in (headers or {}).items():
                if secret:
                    req.add_unredirected_header(name, value)
                else:
                    req.add_header(name, value)
            return urllib.request.urlopen(req, timeout=120)
        except urllib.error.HTTPError as exc:
            if exc.code == 304:
                return exc
            if exc.code not in (429, 500, 502, 503, 504) or attempt == 4:
                if secret:
                    raise api_failure("OpenFEC", exc) from None
                raise
            wait = exc.headers.get("Retry-After", "")
            time.sleep(min(int(wait), 120) if wait.isdigit() else 2 ** (attempt + 1))
        except (OSError, http.client.HTTPException) as exc:
            if attempt == 4:
                if secret:
                    raise api_failure("OpenFEC", exc) from None
                raise
            time.sleep(2 ** (attempt + 1))


class _ShortResponse(ValueError):
    """The server closed a body before its advertised length."""


def _read_response(url, headers, consume):
    """Retry body reads separately from opening the request. Restart at byte zero
    (or the same requested range) so bytes from different versions never mix.
    """
    for attempt in range(3):
        with request(url, headers) as response:
            try:
                return consume(response)
            except (http.client.IncompleteRead, ConnectionError, TimeoutError, _ShortResponse,
                    json.JSONDecodeError, zipfile.BadZipFile):
                if attempt == 2:
                    raise
        time.sleep(2 ** (attempt + 1))


def _read_json(response, secret=None):
    raw = response.read()
    reject_key_echo(raw, secret)
    size = getattr(response, "headers", {}).get("Content-Length")
    if size is not None and (not str(size).isdecimal() or len(raw) != int(size)):
        raise _ShortResponse("Incomplete OpenFEC response")
    return json.loads(raw)


def digest(path):
    sha = hashlib.sha256()
    with path.open("rb") as content:
        for part in iter(lambda: content.read(1024 * 1024), b""):
            sha.update(part)
    return sha.hexdigest()


class Sources:
    def __init__(self, cache, cycle, offline=False):
        self.cycle = cycle
        self.start, self.end = cycle_dates(cycle)
        self.cutoff = as_of().isoformat()
        self.cache = Path(cache) / str(cycle)
        self.cache.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.offline = offline
        self.loaded = {}
        self.page_dates = []

    def bulk(self, name, url=None):
        """Revalidate independently. Replaying a cached source never changes its dates."""
        url = url or f"{BULK}{self.cycle}/{name}"
        path = self.cache / name
        meta = self.cache / (name + ".json")
        prior = json.loads(meta.read_text()) if meta.exists() else {}
        valid = (prior.get("url") == url and path.is_file() and path.stat().st_size == prior.get("bytes")
                 and digest(path) == prior.get("sha256"))
        if self.offline:
            if not valid:
                raise ValueError(f"Unverified or unavailable cached FEC file: {name}")
            if prior["sourceDate"] > self.cutoff:
                raise ValueError(f"{name} is newer than INPUT_AS_OF")
            self.loaded[name] = prior
            return path
        headers = {}
        if valid and not os.environ.get("FEC_REFRESH"):
            if prior.get("etag"):
                headers["If-None-Match"] = prior["etag"]
            elif prior.get("lastModified"):
                headers["If-Modified-Since"] = prior["lastModified"]

        def download(response):
            if response.status == 304:
                if not valid:
                    raise ValueError("304 without trusted cached file")
                return prior
            if response.status != 200:
                raise ValueError(f"Unexpected bulk response status: {response.status}")
            else:
                modified = response.headers.get("Last-Modified")
                day = parsedate_to_datetime(modified).date().isoformat() if modified else datetime.now(timezone.utc).date().isoformat()
                if day > self.cutoff:
                    raise ValueError(f"{name} is newer than INPUT_AS_OF. Restore an archived release.")
                temp = path.with_suffix(path.suffix + ".partial")
                sha = hashlib.sha256()
                try:
                    with temp.open("wb") as handle:
                        for block in iter(lambda: response.read(1024 * 1024), b""):
                            sha.update(block)
                            handle.write(block)
                    size = temp.stat().st_size
                    if not size or int(response.headers.get("Content-Length", size)) != size:
                        raise _ShortResponse(f"Incomplete FEC source: {name}")
                    if name.endswith(".zip"):
                        with zipfile.ZipFile(temp) as z:
                            if not any(f.file_size for f in z.infolist()):
                                raise ValueError(f"Empty FEC archive: {name}")
                    else:
                        with temp.open("rb") as check:
                            if check.read(128).lstrip().startswith(b"<"):
                                raise ValueError(f"Unexpected HTML for {name}")
                    state = dict(url=url, bytes=size, etag=response.headers.get("ETag"),
                                 sourceDate=day, lastModified=modified, sha256=sha.hexdigest())
                    # Preserve each changed generation for offline replay without copying large ZIPs.
                    if valid and prior["sha256"] != state["sha256"]:
                        archive = self.cache / "archive" / prior["sha256"]
                        archive.mkdir(parents=True, exist_ok=True)
                        if not (archive / name).exists():
                            os.link(path, archive / name)
                            write_json(archive / meta.name, prior)
                    temp.replace(path)
                    return state
                finally:
                    temp.unlink(missing_ok=True)

        state = _read_response(url, headers, download)
        if state["sourceDate"] > self.cutoff:
            raise ValueError(f"{name} is newer than INPUT_AS_OF")
        state["checkedAt"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
        write_json(meta, state)
        self.loaded[name] = state
        return path

    def pages(self, endpoint, filters, keyset=False):
        """Per-endpoint pagination. Never persist the API key in URLs, errors or cache names."""
        key = os.environ.get("FEC_API_KEY")
        if not self.offline and (not key or key == "DEMO_KEY"):
            raise ValueError("A registered FEC_API_KEY is required for OpenFEC refreshes")
        url = API + endpoint.strip("/") + "/"
        params = {**filters, "per_page": 100}
        visited = set()
        total = 0
        expected = None
        while True:
            query = urllib.parse.urlencode(sorted(params.items()), doseq=True)
            check_api_url(url + "?" + query, API, key)
            if query in visited:
                raise ValueError("Stalled FEC pagination")
            visited.add(query)
            tag = hashlib.sha256((url + "?" + query).encode()).hexdigest()
            file = self.cache / "pages" / f"{tag}.json"
            meta = file.with_suffix(".meta")
            if self.offline:
                saved = json.loads(meta.read_text())
                reject_key_echo(saved, key)
                if (saved["url"] != url + "?" + query or saved["sha256"] != digest(file)
                        or saved["sourceDate"] > self.cutoff):
                    raise ValueError("Incomplete or outdated OpenFEC page history")
                data = json.loads(file.read_text())
                reject_key_echo(data, key)
            else:
                try:
                    data = _read_response(url + "?" + query, {"X-Api-Key": key},
                                          lambda reply: _read_json(reply, key))
                except (http.client.HTTPException, OSError, ValueError) as err:
                    raise api_failure("OpenFEC", err) from None
                reject_key_echo(data, key)
                if "results" not in data or "pagination" not in data:
                    raise ValueError("Malformed OpenFEC page")
                write_json(file, data, indent=None)
                saved = dict(sourceDate=self.cutoff, sha256=digest(file), url=url + "?" + query)
                write_json(meta, saved)
            self.page_dates.append(saved["sourceDate"])
            info, rows = data["pagination"], data["results"]
            if info.get("is_count_exact", not keyset):
                if expected is not None and expected != info["count"]:
                    raise ValueError("FEC result count changed during retrieval")
                expected = info["count"]
            total += len(rows)
            yield from rows
            if not rows or expected == total:
                break
            if keyset:
                if not info.get("last_indexes"):
                    if len(rows) == 100:
                        raise ValueError("Missing FEC cursor")
                    break
                params = {**filters, "per_page": 100, **info["last_indexes"]}
            else:
                if params.get("page", 1) >= info["pages"]:
                    break
                params["page"] = params.get("page", 1) + 1
        if expected is not None and total != expected:
            raise ValueError("Incomplete OpenFEC pages")

    def form(self, number, archive_day, sha=None):
        """Read a single .fec member, checking ZIP CRC, archive identity and optional reviewed hash."""
        if not str(number).isdigit() or not re.fullmatch(r"\d{8}", archive_day):
            raise ValueError("Invalid FEC file identifier")
        if datetime.strptime(archive_day, "%Y%m%d").date().isoformat() > self.cutoff:
            raise ValueError("Report archive newer than cutoff")
        name = f"{number}.fec"
        path = self.cache / "forms" / (archive_day + "-" + name)
        if not path.exists():
            if self.offline:
                raise FileNotFoundError(path)
            with zipfile.ZipFile(remote_archive(archive_day)) as archive:
                if archive.getinfo(name).file_size > 256 * 1024 * 1024:
                    raise ValueError("Oversized form needs manual review")
                raw = archive.read(name)
            if not raw.startswith(b"HDR"):
                raise ValueError(f"Invalid e-filing {number}")
            path.parent.mkdir(exist_ok=True)
            temp = path.with_suffix(".part")
            temp.write_bytes(raw)
            temp.replace(path)
        raw = path.read_bytes()
        if sha and hashlib.sha256(raw).hexdigest() != sha:
            raise ValueError(f"Reviewed FEC report changed: {number}")
        return raw

    def locate(self, number, day):
        """A late evening submission may be in the next UTC archive."""
        for delta in (0, 1):
            archive = (date.fromisoformat(day) + timedelta(days=delta)).strftime("%Y%m%d")
            try:
                return archive, self.form(number, archive)
            except (KeyError, FileNotFoundError):
                continue
            except urllib.error.HTTPError as exc:
                if exc.code != 404:
                    raise
        raise ValueError(f"FEC report {number} absent from daily archives")


class _Archive(io.RawIOBase):
    """Seekable byte ranges for the FEC daily ZIPs that can exceed 2 GB."""
    def __init__(self, day):
        with request(f"{BULK}electronic/{day}.zip", method="HEAD") as response:
            self.url = response.url
            self.size = int(response.headers["Content-Length"])
            self.etag = response.headers.get("ETag")
        self.pos, self.start, self.block = 0, 0, b""

    def seekable(self):
        return True

    def seek(self, offset, whence=0):
        self.pos = (0, self.pos, self.size)[whence] + offset
        return self.pos

    def tell(self):
        return self.pos

    def read(self, n=-1):
        n = self.size - self.pos if n < 0 else min(n, self.size - self.pos)
        if n <= 0:
            return b""
        if not self.start <= self.pos <= self.start + len(self.block) - n:
            start = max(0, self.size-524288) if self.pos > self.size-524288 else self.pos
            end = min(self.size, self.pos + max(131072, n))

            def read_range(response):
                if response.status != 206 or self.etag != response.headers.get("ETag"):
                    raise ValueError("FEC archive unavailable or changed mid-read")
                expected = f"bytes {start}-{end - 1}/{self.size}"
                if response.headers.get("Content-Range") != expected:
                    raise ValueError("Incorrect FEC archive range")
                block = response.read()
                if len(block) != end - start:
                    raise _ShortResponse("Incomplete FEC archive range")
                return block

            self.block = _read_response(self.url, {"Range": f"bytes={start}-{end-1}"}, read_range)
            self.start = start
        result = self.block[self.pos-self.start:self.pos-self.start+n]
        self.pos += len(result)
        return result


@lru_cache(maxsize=6)
def remote_archive(day):
    return _Archive(day)

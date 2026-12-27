"""Content-addressed downloads for public records. Never put keys in cache names or logs."""
from __future__ import annotations

import email.utils
import hashlib
import json
import os
import random
import subprocess
import tempfile
import time
import urllib.parse
from datetime import date, datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
CACHE = Path(os.environ.get("SOURCE_CACHE", ROOT / ".cache" / "sources"))


def today():
    return date.fromisoformat(os.environ.get("INPUT_AS_OF") or datetime.now(timezone.utc).date().isoformat())


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def atomic(path, raw):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        f.write(raw)
    os.replace(f.name, path)


def save(path, obj):
    atomic(path, (json.dumps(obj, ensure_ascii=False, indent=1, allow_nan=False) + "\n").encode())


def read(path, default=None):
    return json.loads(Path(path).read_bytes()) if Path(path).is_file() else default


def fetch(url, *, offline=False, refresh=True, api_key=None, max_bytes=60_000_000,
          validate=None, cache=CACHE, headers=None):
    """Revalidate mutable endpoints. A failed download never replaces a known-good cache entry."""
    url = urllib.parse.urldefrag(url)[0]
    split = urllib.parse.urlsplit(url)
    if split.scheme != "https" or split.username or not split.hostname:
        raise ValueError("Expected a public HTTPS source")
    key = digest(url.encode())
    index = cache / "index" / (key + ".json")
    meta = read(index, {})
    path = cache / "objects" / meta.get("sha256", "none")
    if offline or (not refresh and path.is_file()):
        raw = path.read_bytes()
        if digest(raw) != meta["sha256"]:
            raise ValueError("Cache checksum mismatch")
        if validate:
            validate(raw)
        return raw, meta
    cache.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=cache) as work:
        body, head = Path(work) / "body", Path(work) / "headers"
        cmd = ["curl", "--silent", "--show-error", "--proto", "=https", "--compressed",
               "--connect-timeout", "12", "--max-time", "65", "--max-filesize", str(max_bytes),
               "-A", "Lobbied.org public record research", "-D", str(head), "-o", str(body),
               "-w", "%{http_code}"]
        if api_key:
            # Never forward a secret to a redirected host.
            cmd += ["-H", "X-Api-Key: " + api_key]
        else:
            cmd += ["--location", "--max-redirs", "5"]
        for h in headers or []:
            cmd.extend(["-H", h])
        if path.is_file():
            if meta.get("etag"):
                cmd += ["-H", "If-None-Match: " + meta["etag"]]
            elif meta.get("modified"):
                cmd += ["-H", "If-Modified-Since: " + meta["modified"]]
        for attempt in range(3):
            result = subprocess.run(cmd + [url], capture_output=True, text=True)
            status = result.stdout.strip()
            fields = {}
            if head.exists():
                for line in head.read_text(encoding="latin1").splitlines():
                    if line.startswith("HTTP/"):
                        fields.clear()
                    elif ":" in line:
                        k, v = line.split(":", 1)
                        fields[k.lower()] = v.strip()
            if not result.returncode and status == "304" and path.is_file():
                raw = path.read_bytes()
                if digest(raw) != meta["sha256"]:
                    raise ValueError("304 for corrupt cache")
                meta = {**meta, "checkedAt": today().isoformat()}
                break
            if not result.returncode and status == "200" and body.stat().st_size:
                raw = body.read_bytes()
                if len(raw) > max_bytes:
                    raise ValueError("Response exceeded limit")
                sha = digest(raw)
                meta = dict(url=url, sha256=sha, bytes=len(raw), etag=fields.get("etag"),
                            modified=fields.get("last-modified"), checkedAt=today().isoformat(),
                            retrievedAt=today().isoformat(), contentType=fields.get("content-type"))
                path = cache / "objects" / sha
                break
            if attempt == 2 or (not result.returncode and status not in ("408","429","500","502","503","504")):
                raise OSError(f"{split.hostname} responded {status} (curl {result.returncode})")
            retry = fields.get("retry-after", "")
            try:
                seconds = int(retry)
            except ValueError:
                try:
                    seconds = email.utils.parsedate_to_datetime(retry).timestamp() - time.time()
                except (ValueError, TypeError):
                    seconds = 2 ** attempt
            if seconds > 90:
                raise OSError("Retry window exceeds run budget")
            time.sleep(max(1, seconds) + random.random())
        if validate:
            validate(raw)
        if not path.is_file():
            atomic(path, raw)
        save(index, meta)
        return raw, meta

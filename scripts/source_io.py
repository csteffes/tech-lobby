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


def reject_key_echo(value, secret):
    """Fail before caching or parsing a response that reflects the request key."""
    if not secret:
        return
    raw = value if isinstance(value, bytes) else json.dumps(value, ensure_ascii=False).encode()
    key = secret.encode()
    if key in raw or (b"%" in raw and key in urllib.parse.unquote_to_bytes(raw)):
        raise ValueError("Source returned a credential, refusing to cache it")


def check_api_url(url, prefix, secret):
    """Keys belong in a single header on a trusted HTTPS endpoint."""
    if not url.startswith(prefix) or any(
        name.lower().replace("-", "_") in ("api_key", "apikey", "x_api_key", "token", "access_token", "key")
        for name, _ in urllib.parse.parse_qsl(urllib.parse.urlsplit(url).query, keep_blank_values=True)
    ):
        raise ValueError("Unexpected API URL or credentials in query")
    if secret and not all(33 <= ord(c) <= 126 for c in secret):
        raise ValueError("Invalid API credential")
    reject_key_echo(url, secret)


def api_failure(provider, err):
    """Do not propagate remote reason phrases, redirect URLs or response bodies."""
    status = getattr(err, "code", None)
    detail = f" (HTTP {status})" if isinstance(status, int) else ""
    error = OSError(f"{provider} request failed{detail}")
    if detail:
        error.code = status
    return error


def fetch(url, *, offline=False, refresh=True, api_key=None, max_bytes=60_000_000,
          validate=None, cache=CACHE, headers=None):
    """Revalidate mutable endpoints. A failed download never replaces a known-good cache entry."""
    url = urllib.parse.urldefrag(url)[0]
    split = urllib.parse.urlsplit(url)
    if split.scheme != "https" or split.username or not split.hostname:
        raise ValueError("Expected a public HTTPS source")
    keyed = api_key or split.hostname == "api.regulations.gov"
    check_api_url(url, "https://api.regulations.gov/v4/" if keyed else "https://", api_key)
    for header in headers or []:
        if ("\r" in header or "\n" in header or header.lstrip().startswith("@") or
                header.partition(":")[0].strip().lower() in ("authorization", "x-api-key", "cookie")):
            raise ValueError("Unexpected custom header")
        reject_key_echo(header, api_key)
    key = digest(url.encode())
    index = cache / "index" / (key + ".json")
    meta = read(index, {})
    reject_key_echo(meta, api_key)
    path = cache / "objects" / meta.get("sha256", "none")
    if offline or (not refresh and path.is_file()):
        raw = path.read_bytes()
        reject_key_echo(raw, api_key)
        if digest(raw) != meta["sha256"]:
            raise ValueError("Cache checksum mismatch")
        if validate:
            reject_key_echo(validate(raw), api_key)
        return raw, meta
    cache.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=cache) as work:
        body, head = Path(work) / "body", Path(work) / "headers"
        cmd = ["curl", "--disable", "--silent", "--show-error", "--proto", "=https", "--compressed",
               "--connect-timeout", "12", "--max-time", "65", "--max-filesize", str(max_bytes),
               "-A", "Lobbied.org public record research", "-D", str(head), "-o", str(body),
               "-w", "%{http_code}"]
        stdin = None
        if api_key:
            # Ignore curlrc, do not follow redirects, and keep the key off argv.
            cmd += ["--header", "@-"]
            stdin = f"X-Api-Key: {api_key}\n"
        elif not headers:
            cmd += ["--location", "--max-redirs", "5"]
        for h in headers or []:
            cmd.extend(["-H", h])
        if path.is_file():
            if meta.get("etag"):
                cmd += ["-H", "If-None-Match: " + meta["etag"]]
            elif meta.get("modified"):
                cmd += ["-H", "If-Modified-Since: " + meta["modified"]]
        for attempt in range(3):
            try:
                result = subprocess.run(cmd + [url], input=stdin, capture_output=True, text=True,
                                        env={k: v for k, v in os.environ.items() if not k.endswith("_API_KEY")})
            except (OSError, ValueError, subprocess.SubprocessError) as err:
                if api_key:
                    raise api_failure("Regulations.gov", err) from None
                raise
            status = result.stdout.strip()
            if len(status) != 3 or not status.isdecimal():
                status = "unknown"
            fields = {}
            if head.exists():
                for line in head.read_text(encoding="latin1").splitlines():
                    if line.startswith("HTTP/"):
                        fields.clear()
                    elif ":" in line:
                        k, v = line.split(":", 1)
                        fields[k.lower()] = v.strip()
            reject_key_echo(fields, api_key)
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
        reject_key_echo(raw, api_key)
        reject_key_echo(meta, api_key)
        if validate:
            reject_key_echo(validate(raw), api_key)
        if not path.is_file():
            atomic(path, raw)
        save(index, meta)
        return raw, meta

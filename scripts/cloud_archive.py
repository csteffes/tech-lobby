"""Bounded private R2 storage for released LD-2 archives and rolling raw inputs.

One writer at a time (the publisher's concurrency group or a local bootstrap).
The last verified index stays live until the replacement is complete.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import http.client
import json
import os
import re
import tempfile
import urllib.request
import zipfile
from contextlib import closing
from datetime import date
from pathlib import Path, PurePosixPath

from lda_house import archive_name
from lda_sources import HOUSE
from release import GROUPS, shift, verify
from source_archive import PATTERNS, checksum, inputs
from source_io import DATA, ROOT, read

BUCKET = "lobbied-sources"
PREFIX = "lobbied/v1/"
HEAD = PREFIX + "current"
BLOBS = PREFIX + "blobs/"
CACHE = ROOT / ".cache"
LIMIT = 9_000_000_000
MAX_OBJECTS = 5_000
BLOCK = 64 * 1024**2
MAX_PIN = 192 * 1024**2
MAX_INDEX = 16 * 1024**2
MAX_FILES = 100_000
SHA = re.compile("[a-f0-9]{64}")
ENV = ("R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY")


def client():
    account, access, secret = [os.environ.get(k, "").strip() for k in ENV]
    if not any((account, access, secret)):
        return None
    if not all((account, access, secret)) or not re.fullmatch("[a-f0-9]{32}", account):
        raise ValueError("Incomplete or invalid R2 configuration")
    import boto3
    from botocore.config import Config
    return boto3.client("s3", endpoint_url=f"https://{account}.r2.cloudflarestorage.com",
                        aws_access_key_id=access, aws_secret_access_key=secret, region_name="auto",
                        config=Config(signature_version="s3v4", s3={"addressing_style": "path"},
                                      retries={"total_max_attempts": 1}, connect_timeout=15, read_timeout=180,
                                      request_checksum_calculation="when_required",
                                      response_checksum_validation="when_required"))


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def published_pins(coverage):
    if coverage["status"] != "reconciled" or coverage["unresolved"] or not coverage["periods"]:
        raise ValueError("Unverified disclosure release")
    pins = {}
    for n, row in enumerate(coverage["periods"]):
        pid = shift("2025-q1", n)
        name = archive_name(pid)
        checked = date.fromisoformat(row.get("checkedAt", coverage["checkedAt"]))
        if (row["id"] != pid or row["archive"] != HOUSE + name or row["held"] or
                not 0 < row["published"] <= row["forms"] or not SHA.fullmatch(row["sha256"]) or
                checked > date.fromisoformat(coverage["apiWindow"]["through"])):
            raise ValueError("Invalid published LD-2 pin")
        pins[name] = (row["sha256"], row["forms"])
    if pid != coverage["throughPeriod"]:
        raise ValueError("Incomplete disclosure coverage")
    return pins


def verify_zip(path, pin):
    sha, forms = pin
    if path.is_symlink() or path.stat().st_size > MAX_PIN or checksum(path) != sha:
        raise ValueError("House ZIP does not match the release")
    with zipfile.ZipFile(path) as z:
        names = z.namelist()
        if (len(names) != forms or len(set(names)) != forms or
                any(not n.endswith(".xml") for n in names) or z.testzip() is not None):
            raise ValueError("Invalid House ZIP contents")


def house_files():
    try:
        with urllib.request.urlopen(HOUSE + "LdSearchPastFilings.json", timeout=20) as response:
            return {r["file"] for r in json.loads(response.read(2_000_000))}
    except (OSError, http.client.HTTPException, ValueError, KeyError, TypeError):
        # The regular collector checks the House independently. Restoring
        # extra verified ZIPs here never authorizes skipping its live checks.
        return set()


class CorruptBlob(ValueError):
    def __init__(self, etag):
        super().__init__("Corrupt archive object")
        self.etag = etag


class Store:
    def __init__(self, api):
        self.api = api
        self.reads = self.writes = 0
        self.objects = {}
        params = {}
        for _ in range(6):
            page = api.list_objects_v2(Bucket=BUCKET, MaxKeys=1000, **params)
            for item in page.get("Contents", []):
                self.objects[item["Key"]] = item["Size"]
            if not page.get("IsTruncated"):
                break
            params["ContinuationToken"] = page["NextContinuationToken"]
        else:
            raise ValueError("Bucket listing limit reached")
        self.size = sum(self.objects.values())
        if self.size > LIMIT or len(self.objects) > MAX_OBJECTS:
            raise ValueError("Bucket exceeds the storage or object budget")
        self.checked = set()

    def get(self, key, limit):
        self.reads += 1
        if self.reads > MAX_OBJECTS + 5 or not 0 < self.objects[key] <= limit:
            raise ValueError("Read limit exceeded")
        obj = self.api.get_object(Bucket=BUCKET, Key=key)
        with closing(obj["Body"]) as body:
            raw = body.read(self.objects[key] + 1)
        if len(raw) != self.objects[key] or (key.startswith(BLOBS) and digest(raw) != key[len(BLOBS):]):
            raise CorruptBlob(obj.get("ETag"))
        return raw, obj.get("ETag")

    def put(self, key, raw, etag=None):
        self.writes += 1
        size = self.size + len(raw) - self.objects.get(key, 0)
        if (self.writes > MAX_OBJECTS or size > LIMIT or
                (key not in self.objects and len(self.objects) >= MAX_OBJECTS)):
            raise ValueError("Upload exceeds the private storage budget")
        self.api.put_object(Bucket=BUCKET, Key=key, Body=raw, StorageClass="STANDARD",
                            ContentMD5=base64.b64encode(hashlib.md5(raw, usedforsecurity=False).digest()).decode(),
                            **({"IfMatch": etag} if etag else {"IfNoneMatch": "*"}))
        self.objects[key] = len(raw)
        self.size = size

    def blob(self, raw):
        sha = digest(raw)
        key = BLOBS + sha
        existing = key in self.objects
        if not existing:
            self.put(key, raw)
        if sha not in self.checked:
            try:
                self.get(key, MAX_PIN)  # Verify all new and reused objects before committing.
            except CorruptBlob as err:
                # Recover from an interrupted, uncommitted upload on retry.
                # Only replace a corrupt object with its exact expected bytes.
                if not existing or not err.etag:
                    raise
                self.put(key, raw, err.etag)
                self.get(key, len(raw))
            self.checked.add(sha)
        return sha

    def current(self):
        if HEAD not in self.objects:
            return {"pins": [], "snapshot": None}, None, None
        raw, etag = self.get(HEAD, 64)
        sha = raw.decode("ascii")
        if not SHA.fullmatch(sha) or not etag:
            raise ValueError("Invalid archive pointer")
        index = json.loads(self.get(BLOBS + sha, MAX_INDEX)[0])
        references = index["pins"] + (index["snapshot"] or {"blocks": []})["blocks"]
        if any(not SHA.fullmatch(s) or BLOBS + s not in self.objects for s in references):
            raise ValueError("Incomplete active archive")
        return index, sha, etag

    def clean(self, index, sha, keep):
        # Collect only orphan objects from this namespace, before starting a
        # new generation. Never remove the current index or any of its blobs.
        if sha is None:
            return
        protected = set(index["pins"]) | {sha} | set(keep)
        if index["snapshot"]:
            protected.update(index["snapshot"]["blocks"])
        for key in list(self.objects):
            if key.startswith(BLOBS) and SHA.fullmatch(key[len(BLOBS):]) and key[len(BLOBS):] not in protected:
                self.writes += 1
                if self.writes > MAX_OBJECTS:
                    raise ValueError("Archive cleanup limit reached")
                self.api.delete_object(Bucket=BUCKET, Key=key)
                self.size -= self.objects.pop(key)


def restore_lda(store, pins, folder):
    if folder.is_symlink():
        raise ValueError("Unexpected cache link")
    missing = {n for n in pins if not (folder / n).exists() and not (folder / n).is_symlink()}
    restored = 0
    for name in sorted(missing - (house_files() if missing else set())):
        key = BLOBS + pins[name][0]
        if key not in store.objects:
            continue  # The ordinary collector will still attempt live reconciliation.
        raw, _ = store.get(key, MAX_PIN)
        folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=folder) as tmp:
            path = Path(tmp) / name
            path.write_bytes(raw)
            path.chmod(0o600)
            verify_zip(path, pins[name])
            os.link(path, folder / name)  # Exclusive creation, including concurrent restores.
        restored += 1
    return restored


def capture(store, cache, release, scope, pinned):
    """Pack small files, separating families and large inputs for efficient reuse."""
    files, blocks, families = [], [], set()
    pending = bytearray()
    total = 0

    def flush():
        if pending:
            blocks.append(store.blob(bytes(pending)))
            pending.clear()

    for name, path in inputs(cache):
        family = name.split("/")[0]
        size = path.stat().st_size
        total += size
        if total > LIMIT or len(files) >= MAX_FILES:
            raise ValueError("Raw inputs exceed snapshot limits")
        if family not in families or size >= BLOCK or name in pinned:
            flush()
        families.add(family)
        if name in pinned:
            sha = pinned[name]
            if checksum(path) != sha:
                raise ValueError("Published archive changed during capture")
            blocks.append(sha)
        else:
            h = hashlib.sha256()
            with path.open("rb") as handle:
                while piece := handle.read(min(1024**2, BLOCK - len(pending))):
                    h.update(piece)
                    pending.extend(piece)
                    if len(pending) == BLOCK:
                        flush()
                if handle.tell() != size:
                    raise ValueError("Input size changed during capture")
            sha = h.hexdigest()
            if size >= BLOCK:
                flush()
        files.append([name, size, sha])
    flush()
    names = {f[0] for f in files}
    if families != set(PATTERNS) or not set(pinned) <= names or len(names) != len(files):
        raise ValueError("Missing or duplicate snapshot inputs")
    return dict(release=release, scope=scope, files=files, blocks=blocks, bytes=total)


def sync(store, pins, folder, cache, release, scope=None):
    current, sha, etag = store.current()
    store.clean(current, sha, [pin[0] for pin in pins.values()])
    pinned = {}
    for name, pin in pins.items():
        path = folder / name
        if path.is_file() and not path.is_symlink() and path.stat().st_size <= MAX_PIN and checksum(path) == pin[0]:
            verify_zip(path, pin)
            if store.blob(path.read_bytes()) != pin[0]:
                raise ValueError("House archive changed during upload")
        elif not scope and BLOBS + pin[0] in store.objects:
            store.get(BLOBS + pin[0], MAX_PIN)
        else:
            if scope:
                raise ValueError("All-family capture requires every pinned local archive")
            continue
        pinned["lda/" + name] = pin[0]
    if len(pinned) != len(pins):
        print(f"Partial LD-2 backup ({len(pinned)}/{len(pins)}). Previous index retained.")
        return False
    snapshot = capture(store, cache, release, scope, pinned) if scope else current["snapshot"]
    index = dict(pins=sorted(pinned.values()), release=release, snapshot=snapshot)
    raw = json.dumps(index, separators=(",", ":"), sort_keys=True).encode()
    if len(raw) > MAX_INDEX:
        raise ValueError("Snapshot index exceeds the size limit")
    new = store.blob(raw)
    if new != sha:
        store.put(HEAD, new.encode(), etag)
    print(f"Verified {len(pins)} LD-2 archives. Input collection: {scope or 'unchanged'}. "
          f"Bucket bytes: {store.size}. Writes: {store.writes}.")
    return True


def restore(store, dest):
    snapshot = store.current()[0]["snapshot"]
    if not snapshot or dest.exists() or dest.is_symlink():
        raise ValueError("Restore requires an all-family snapshot and a new directory")
    if len(snapshot["files"]) > MAX_FILES or len(snapshot["blocks"]) > MAX_OBJECTS:
        raise ValueError("Oversized snapshot")
    blocks = iter(snapshot["blocks"])
    chunk = memoryview(b"")
    total = 0
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        tree = Path(tmp) / "cache"
        tree.mkdir(mode=0o700)
        for name, size, sha in snapshot["files"]:
            path = PurePosixPath(name)
            if (not path.parts or path.parts[0] not in PATTERNS or ".." in path.parts or
                    "\\" in name or str(path) != name or size < 0 or total + size > LIMIT):
                raise ValueError("Invalid snapshot path or size")
            target = tree / path
            target.parent.mkdir(parents=True, exist_ok=True)
            total += size
            h = hashlib.sha256()
            with target.open("xb") as handle:
                while size:
                    if not chunk:
                        key = next(blocks, None)
                        if not key:
                            raise ValueError("Missing input block")
                        chunk = memoryview(store.get(BLOBS + key, MAX_PIN)[0])
                    part = chunk[:size]
                    h.update(part)
                    handle.write(part)
                    size -= len(part)
                    chunk = chunk[len(part):]
            if h.hexdigest() != sha:
                raise ValueError("Restored file checksum mismatch")
        if chunk or next(blocks, None) or total != snapshot["bytes"]:
            raise ValueError("Unexpected archive length")
        allowed = {str(p.relative_to(tree)) for family, patterns in PATTERNS.items()
                   for pattern in patterns for p in (tree / family).glob(pattern) if p.is_file()}
        if allowed != {f[0] for f in snapshot["files"]}:
            raise ValueError("Unexpected input outside the source allowlist")
        tree.rename(dest)
    return snapshot["release"], snapshot["scope"]


def full_run(summary, release):
    return bool(summary and summary.get("id") == release and set(summary["groups"]) == set(GROUPS)
                and not summary["offline"] and not summary["failures"] and not summary["held"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("restore-lda", "sync", "restore"))
    parser.add_argument("--bootstrap", action="store_true")
    parser.add_argument("--into", type=Path)
    args = parser.parse_args()
    if (args.action == "restore") != bool(args.into) or (args.bootstrap and args.action != "sync"):
        parser.error("Use restore --into NEW_DIRECTORY, restore-lda, sync, or sync --bootstrap")
    api = client()
    if api is None:
        print("R2 not configured. Private storage skipped.")
        return
    store = Store(api)
    if args.action == "restore":
        release, scope = restore(store, args.into)
        print(f"Restored raw inputs for {release} ({scope}).")
        return
    release = verify(DATA)
    pins = published_pins(read(DATA / "lda-coverage.json"))
    folder = Path(os.getenv("LDA_CACHE", CACHE / "lda"))
    if args.action == "restore-lda":
        print("Restored verified LD-2 archives:", restore_lda(store, pins, folder))
    else:
        scope = "local-bootstrap" if args.bootstrap else (
            "all-groups" if full_run(read(CACHE / "refresh/latest.json"), release) else None)
        sync(store, pins, folder, CACHE, release, scope)


if __name__ == "__main__":
    try:
        main()
    except Exception as err:
        # Omit SDK exception text, request signatures, endpoints and environment values.
        raise SystemExit(f"Private archive operation failed ({type(err).__name__}). Check access, integrity and limits.") from None

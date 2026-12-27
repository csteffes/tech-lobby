"""Private input snapshots for an offline rebuild. Never publish this directory."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

from source_io import ROOT, DATA, save, read
from release import verify

# Allow only raw source families and their lookup indexes. Exclude HTTP headers,
# jobs, generated financial subsets, temporary files, scripts, logs and credentials.
PATTERNS = {
    "lda": ("*.zip", "????????-????-????-????-????????????.html", "api/*.json",
            "archives.json", "LdSearchPastFilings.json", "posting-watermark.json",
            "LC/index/*.json", "LC/objects/*", "LC/*.zip"),
    "fec": ("20??/*.csv", "20??/*.csv.json", "20??/*.zip", "20??/*.zip.json",
            "20??/forms/*.fec", "20??/periodic.json", "20??/pages/*.json", "20??/pages/*.meta"),
    "congress": ("refs/**/*.json", "raw/*"),
    "sources": ("**/index/*.json", "**/objects/*", "irs/**/*", "state/**/*"),
}


def checksum(path):
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def ensure_private(store):
    if store.resolve().is_relative_to(ROOT) and not store.resolve().is_relative_to(ROOT / ".cache"):
        raise ValueError("Keep private sources outside the repository or under .cache")
    store.mkdir(mode=0o700, parents=True, exist_ok=True)
    if store.is_symlink() or store.stat().st_mode & 0o077:
        raise ValueError("Use a private archive directory with permissions 0700")
    if any((store / p).is_symlink() for p in ("indexes", "blobs")):
        raise ValueError("Unexpected archive link")


def inputs(cache):
    for family, patterns in PATTERNS.items():
        variable = "SOURCE_CACHE" if family == "sources" else family.upper() + "_CACHE"
        path = Path(os.getenv(variable, cache / family))
        if not path.is_dir():
            raise ValueError("Missing cache for " + family)
        for pattern in patterns:
            for item in sorted(path.glob(pattern)):
                if not item.is_file() or item.name.endswith((".partial", ".part")):
                    continue
                if item.is_symlink() or not item.resolve().is_relative_to(path.resolve()):
                    raise ValueError("Unexpected link in source directory")
                yield str(Path(family) / item.relative_to(path)), item


def capture(store, cache, release, revision):
    """Write immutable blobs first and publish the private index last."""
    ensure_private(store)
    if any(store.resolve().is_relative_to((cache / name).resolve()) for name in PATTERNS):
        raise ValueError("The archive must be separate from the source caches")
    blobs = store / "blobs"
    blobs.mkdir(exist_ok=True)
    files = {}
    for name, src in inputs(cache):
        sha = checksum(src)
        obj = blobs / sha
        if not obj.exists():
            with tempfile.TemporaryDirectory(dir=store) as tmp:
                new = Path(tmp) / "raw"
                shutil.copyfile(src, new)
                if checksum(new) != sha:
                    raise ValueError("Changed source during archival")
                new.chmod(0o400)
                new.replace(obj)
        elif obj.is_symlink() or checksum(obj) != sha:
            raise ValueError("Corrupt private source object")
        files[name] = sha
    index = dict(release=release, revision=revision, files=files)
    key = hashlib.sha256(json.dumps(index, sort_keys=True).encode()).hexdigest()
    save(store / "indexes" / (key + ".json"), index)
    return key


def restore(store, key, dest):
    """Verify a private snapshot before promoting it to a new cache."""
    if not re.fullmatch(r"[a-f0-9]{64}", key) or dest.exists() or dest.is_symlink():
        raise ValueError("Supply a snapshot key and a new cache directory")
    ensure_private(store)
    index = read(store / "indexes" / (key + ".json"))
    if hashlib.sha256(json.dumps(index, sort_keys=True).encode()).hexdigest() != key:
        raise ValueError("Invalid private source manifest")
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        cache = Path(tmp) / "cache"
        cache.mkdir(mode=0o700)
        for name, sha in index["files"].items():
            path = Path(name)
            if (not path.parts or path.parts[0] not in PATTERNS or ".." in path.parts
                    or not re.fullmatch(r"[a-f0-9]{64}", sha)):
                raise ValueError("Invalid private source path")
            src, target = store / "blobs" / sha, cache / path
            if src.is_symlink():
                raise ValueError("Unexpected source link")
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, target)
            if checksum(target) != sha:
                raise ValueError("Private source checksum mismatch")
        cache.rename(dest)
    return index["release"]


def capture_release(store, release):
    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    return capture(store, ROOT / ".cache", release, revision)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("store", type=Path)
    parser.add_argument("--restore", metavar="KEY")
    parser.add_argument("--into", type=Path)
    args = parser.parse_args()
    if bool(args.restore) != bool(args.into):
        parser.error("--restore and --into are used together")
    if args.restore:
        print(restore(args.store, args.restore, args.into))
    else:
        print(capture_release(args.store, verify(DATA)))

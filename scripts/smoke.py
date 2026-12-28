"""Verify the actual production server, including streamed route errors and RSS."""
from __future__ import annotations

import argparse
import http.client
import json
import socket
import subprocess
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from contextlib import contextmanager

from source_io import DATA, ROOT, read

PATHS = {
    "/": "AI", "/companies": "Companies", "/companies/nvidia": "NVIDIA", "/trends": "Trends",
    "/filings": "AI filings", "/firms": "Firms", "/bills": "Bills", "/bills/catalog": "Congress",
    "/bills/s6088": "6088", "/money": "PAC", "/nonprofits/code-org": "Annual tax returns",
    "/research/states": "LegiScan",
    "/research/hearings?material=published": "Hearing PDF",
    "/research/hearings?material=statement&q=Spalter": "Jonathan Spalter",
    "/research/hearings?material=published&q=63445": "119-senate-338140",
    "/research/records?q=Cohere": "Cohere-AI-RFI-2025.pdf", "/research/hearings": "testimony",
    "/research/disclosures?q=301842991": "Playground", "/feed": "AI policy feed", "/watch": "watchlist",
    "/research/disclosures?view=contributions&q=Shopify": "SHOPIFY INC",
    "/research/disclosures?view=related&q=GenAI": "AI spelling variant",
    "/companies/workiva": "Workiva", "/firms/ejk-llc": "EJK", "/method": "Data coverage",
}


def get(url):
    request = urllib.request.Request(url, headers={"User-Agent": "Lobbied release verification", "Cache-Control": "no-cache"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=50) as response:
                if response.status != 200:
                    raise RuntimeError(f"{url} returned {response.status}")
                return response.read().decode("utf-8")
        except (OSError, http.client.HTTPException) as exc:
            if attempt == 2 or getattr(exc, "code", 0) not in (0, 408, 429, 500, 502, 503, 504):
                raise
            time.sleep(2 ** attempt)


@contextmanager
def server(args):
    if not args.start:
        yield args.origin.rstrip("/")
        return
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    proc = subprocess.Popen([ROOT / "node_modules/.bin/next", "start", "-H", "127.0.0.1", "-p", str(port)], cwd=ROOT)
    try:
        yield f"http://127.0.0.1:{port}"
    finally:
        proc.terminate()
        proc.wait(timeout=15)


def check(base, deadline):
    release = read(DATA / "release.json")
    while True:
        try:
            actual = json.loads(get(base + "/release.json"))
            if actual != release:
                raise ValueError("Waiting for release " + release["id"])
            break
        except (ValueError, OSError, KeyError, http.client.HTTPException):
            if time.monotonic() >= deadline:
                raise
            time.sleep(2 if base.startswith("http://127.") else 15)
    errors = []
    for path, expected in PATHS.items():
        try:
            html = get(base + path)
            if (expected.lower() not in html.lower() or 'id="__next_error__"' in html or
                    "NEXT_HTTP_ERROR_FALLBACK;404" in html or (path == "/method" and release["id"] not in html)):
                errors.append(path)
        except (OSError, http.client.HTTPException) as err:
            errors.append(path + " " + str(err))
    items = ET.fromstring(get(base + "/feed.xml")).findall(".//item")
    if not items or len(items) != len({item.findtext("guid") for item in items}):
        errors.append("/feed.xml")
    if errors:
        raise RuntimeError("Smoke checks failed for " + ", ".join(errors))
    print(f"Verified release {release['id']} on {base}, {len(PATHS)} pages and {len(items)} RSS items")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--start", action="store_true")
    parser.add_argument("--origin", default="https://lobbied.org")
    parser.add_argument("--wait", type=int, default=45)
    args = parser.parse_args()
    with server(args) as base:
        check(base, time.monotonic() + args.wait)

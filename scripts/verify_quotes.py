#!/usr/bin/env python3
"""Check every quote in data/evidence/*.json against the sources cited with it.

Downloads are cached in .cache/quotes. A quote passes when each passage between
" ... " appears in the text of at least one cited source, ignoring case,
whitespace, curly quotes and dashes. PDFs are read with pypdf. Sources that could
not be downloaded are reported as unreachable, which is not the same as a quote
being absent. Writes data/quote-report.json. Pass --changed to check only new
quotations, changed URLs and previously unreachable records.
"""
import argparse
import glob
import hashlib
import io
import json
import os
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, ".cache/quotes")
os.makedirs(CACHE, exist_ok=True)
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"


def norm(t):
    for a, b in {"\u2019": "'", "\u2018": "'", "\u201c": '"', "\u201d": '"', "\u2013": "-", "\u2014": "-",
                 "\u00a0": " ", "\u2011": "-", "\u00ad": "", "\u2010": "-", "\u2012": "-", "\u2212": "-",
                 "\ufb01": "fi", "\ufb02": "fl", "\ufb00": "ff", "\ufb03": "ffi", "\ufb04": "ffl"}.items():
        t = t.replace(a, b)
    t = t.replace("-\n", "").replace("``", '"').replace("''", '"')
    return re.sub(r"\s+", " ", t).strip().lower()


def loose(t):
    """Letters and digits only, so PDF line breaks and punctuation cannot hide a match."""
    return re.sub(r"[^a-z0-9]", "", norm(t))


def fetch(url):
    h = hashlib.sha1(url.encode()).hexdigest()
    path = os.path.join(CACHE, h)
    meta = path + ".code"
    if os.path.exists(path) and os.path.exists(meta) and os.path.getsize(path) > 0 and open(meta).read().strip() == "200":
        return "200", path
    ua = "CongressTracker research (public records check)" if "sec.gov" in url else UA
    # A cached failure is retried; a cached success is reused.
    if os.path.exists(meta) and open(meta).read().strip() != "200":
        os.remove(meta)
    p = subprocess.run(["curl", "-sSL", "--compressed", "-m", "60", "-A", ua, "-o", path, "-w", "%{http_code}", url],
                       capture_output=True, text=True)
    code = p.stdout.strip() or "000"
    if code != "200" and os.path.exists(meta) and open(meta).read().strip() == "200" and os.path.getsize(path) > 0:
        return "200", path
    open(meta, "w").write(code)
    return code, path


TEXT = {}


class VisibleText(HTMLParser):
    """Read text split across markup, including one-line-per-row legislative documents."""
    def __init__(self):
        super().__init__()
        self.parts = []
        self.hidden = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "noscript"):
            self.hidden += 1

    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript"):
            self.hidden = max(0, self.hidden - 1)

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)


def text_of(url):
    if url in TEXT:
        return TEXT[url]
    code, path = fetch(url)
    text = None
    if code == "200" and os.path.exists(path) and os.path.getsize(path) > 0:
        raw = open(path, "rb").read()
        if raw[:4] == b"%PDF":
            try:
                from pypdf import PdfReader
                text = " ".join((pg.extract_text() or "") for pg in PdfReader(io.BytesIO(raw)).pages)
            except Exception:
                text = None
        else:
            s = raw.decode("utf-8", "ignore")
            try:
                from bs4 import BeautifulSoup
                soup = BeautifulSoup(s, "lxml")
                for x in soup(["script", "style", "noscript"]):
                    x.decompose()
                s = soup.get_text(" ") + " " + s
            except Exception:
                parser = VisibleText()
                parser.feed(s)
                parser.close()
                s = " ".join(parser.parts) + " " + s
            import html
            text = html.unescape(s)
        if text is not None:
            # Congressional Record page breaks and bill line numbers sit inside sentences.
            text = re.sub(r"\[\[Page [^\]]+\]\]", " ", text)
        if text is not None and len(text.strip()) < 200:
            text = None
    TEXT[url] = (code, text)
    return TEXT[url]


def collect():
    """quote -> set of urls cited alongside it."""
    found = {}

    def add(q, urls):
        if isinstance(q, str) and q.strip():
            found.setdefault(q, set()).update(u for u in urls if u)

    def srcs(o):
        return [s.get("url") for s in (o.get("sources") or []) if isinstance(s, dict)]

    for path in sorted(glob.glob(os.path.join(ROOT, "data/evidence/*.json"))):
        d = json.load(open(path))
        for p in d.get("positions", []):
            add(p.get("quote"), srcs(p))
        for o in d.get("objectives", []):
            add(o.get("requestQuote"), srcs(o))
        for c in d.get("comparisons", []):
            for side in ("left", "right", "before"):
                s = c.get(side) or {}
                add(s.get("text"), [(s.get("source") or {}).get("url")])
        for t in d.get("timelines", []):
            for e in t.get("events", []):
                add(e.get("quote"), srcs(e))
        for pv in d.get("provisions", []):
            for s in pv.get("steps", []):
                add(s.get("excerpt"), srcs(s))
        for b in d.get("burdens", []):
            for item in (b.get("thresholds") or []) + (b.get("requirements") or []):
                add(item.get("quote"), srcs(b))
    return found


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--changed", action="store_true")
    args = parser.parse_args()
    quotes = collect()
    path = os.path.join(ROOT, "data/quote-report.json")
    prior = json.load(open(path))["quotes"] if args.changed and os.path.exists(path) else {}
    pending = {q: us for q, us in quotes.items()
               if prior.get(q, {}).get("sources") != sorted(us) or prior[q]["status"] == "unreachable"}
    urls = sorted({u for s in pending.values() for u in s})
    print(f"{len(pending)} quotes, {len(urls)} sources", flush=True)
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(text_of, urls))
    report = {}
    for q, us in quotes.items():
        if q not in pending:
            report[q] = prior[q]
            continue
        parts = [p for p in q.split(" ... ") if p.strip()]
        texts = [(u,) + text_of(u) for u in us]
        readable = [(u, t) for u, code, t in texts if t]
        status = "unreachable"
        where = None
        for u, t in readable:
            nt, lt = norm(t), loose(t)
            if all(norm(p) in nt for p in parts) or all(loose(p) in lt for p in parts):
                status, where = "found", u
                break
            # Bill PDFs print a line number between words. Drop a number only when the quote itself does not use it.
            kept = set(re.findall(r"\d+", q))
            stripped = re.sub(r"(?<=\s)\d{1,3}(?=\s)", lambda m: m.group(0) if m.group(0) in kept else " ", t)
            if all(loose(p) in loose(stripped) for p in parts):
                status, where = "found", u
        if status != "found" and readable:
            status = "missing"
        report[q] = {"status": status, "url": where, "sources": sorted(us),
                     "codes": {u: code for u, code, t in texts}}
    counts = {}
    for r in report.values():
        counts[r["status"]] = counts.get(r["status"], 0) + 1
    json.dump({"counts": counts, "quotes": report}, open(path, "w"),
              indent=1, ensure_ascii=False)
    print(counts)
    for q, r in report.items():
        if r["status"] != "found":
            print(r["status"].upper(), q[:110], "|", r["sources"][:1])


if __name__ == "__main__":
    sys.exit(main())

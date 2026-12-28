#!/usr/bin/env python3
"""Verify each excerpt against its own citation. Recheck changed or expired sources monthly."""
import argparse
import json
import re
import subprocess
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from html.parser import HTMLParser
from urllib.parse import urldefrag, urlsplit

from quote_claims import claims, valid
from source_io import CACHE, DATA, fetch, read, save, today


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


def extract(url, offline):
    try:
        raw, meta = fetch(url, cache=CACHE / "quotes", offline=offline)
        # Full-text Federal Register responses identify the notice. A generic
        # HTML response at that URL does not establish removal of a passage.
        parts = urlsplit(url)
        document = re.fullmatch(r"/documents/full_text/text/\d{4}/\d{2}/\d{2}/(\d{4}-\d+)\.txt", parts.path)
        if parts.hostname == "www.federalregister.gov" and document and document[1].encode() not in raw:
            return {}, []
        if raw.startswith(b"%PDF"):
            texts = []
            for switch in ([], ["-layout"]):
                proc = subprocess.run(["pdftotext", *switch, "-", "-"], input=raw, capture_output=True, timeout=45)
                if proc.returncode == 0:
                    texts.append(proc.stdout.decode(errors="replace"))
        else:
            # An HTTP 200 access screen cannot tell us if a passage was removed.
            # A previously unverified claim remains withheld in either case.
            if re.search(rb"<title[^>]*>\s*(?:Just a moment\.{0,3}|Access Denied|Attention Required! \| Cloudflare|Request Access|Checking your browser)\s*</title>",
                         raw[:16384], re.I):
                return {}, []
            parser = VisibleText()
            parser.feed(raw.decode("utf-8", "replace"))
            parser.close()
            texts = [" ".join(parser.parts)]
        texts = [re.sub(r"\[\[Page [^\]]+\]\]", " ", t) for t in texts if len(t.strip()) >= 100]
        return meta, texts
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return {}, []


def locate(q, text, url):
    """Offsets in normalized text. Ellipses must preserve order, and use the same source."""
    parts = [part for part in re.split(r"\s+\.\.\.\s+", q) if part.strip()]
    fragment = re.search(r"#page=(\d+)", url)
    if fragment:
        page = int(fragment[1])
        text = "\f".join(text.split("\f")[page-1:page+1])
    else:
        page = 1
    for mode in ("normalized", "alphanumeric", "bill-lines"):
        if mode == "bill-lines":
            if not any(host in url for host in ("govinfo.gov/", "congress.gov/", ".house.gov/", ".senate.gov/")):
                continue
            text = re.sub(r"(?m)^\s*\d{1,2}\s+", "", text)
        transform = norm if mode == "normalized" else loose
        pages = [transform(p) for p in text.split("\f")]
        corpus = (" " if mode == "normalized" else "").join(pages)
        spans = []
        offset = 0
        for part in parts:
            query = transform(part)
            start = corpus.find(query, offset)
            if start == -1 or not query:
                break
            offset = start + len(query)
            spans.append([start, offset])
        else:
            if spans:
                return {"spans": spans, "normalization": mode, "startPage": page}
    return None


def check(q, urls, previous, documents):
    accessible = set()
    for url in urls:
        meta, texts = documents[urldefrag(url)[0]]
        for i, text in enumerate(texts):
            span = locate(q, text, url)
            if span:
                return dict(status="found", url=url, sha256=meta["sha256"], verifiedAt=meta["checkedAt"],
                            layout=bool(i), **span)
            # The publisher sometimes serves a two-paragraph preview at the
            # original article URL. It cannot disprove a previously seen quote.
            if urlsplit(url).hostname == "www.washingtonexaminer.com":
                body = norm(text)
                if ("subscribe for full access to washington examiner" in body
                        and "digital subscriber?" in body and "get unlimited access" in body):
                    continue
            accessible.add(url)
    if valid(previous, urls) and previous["url"] not in accessible:
        return {**previous, "availability": "unreachable"}
    return {"status": "missing" if accessible else "unreachable",
            "url": None}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--changed", action="store_true")
    parser.add_argument("--offline", action="store_true")
    args = parser.parse_args()
    report = DATA / "quote-report.json"
    prior = read(report, {}).get("claims", {})
    targets = {}
    for path in sorted((DATA / "evidence").glob("*.json")):
        for kind, records in read(path).items():
            if isinstance(records, list):
                for record in records:
                    if isinstance(record, dict):
                        for key, q, urls in claims(kind, record):
                            targets[key] = (q, urls)
    pending = {}
    for key, (q, urls) in targets.items():
        prev = prior.get(key, {})
        if (args.changed and valid(prev, urls) and not prev.get("availability") and
                0 <= (today() - date.fromisoformat(prev["verifiedAt"])).days < 30):
            continue
        pending[key] = urls
    urls = sorted({urldefrag(u)[0] for us in pending.values() for u in us})
    print(f"{len(pending)} claims, {len(urls)} sources", flush=True)
    with ThreadPoolExecutor(5) as pool:
        documents = dict(zip(urls, pool.map(lambda u: extract(u, args.offline), urls)))
    proofs, quotes = {}, {}
    for key, (q, urls) in targets.items():
        hit = check(q, urls, prior.get(key, {}), documents) if key in pending else prior[key]
        proofs[key] = hit
        # Compatibility index for the comparison view. Only claims authorize publication.
        quotes.setdefault(q, {"url": hit["url"], "status": hit["status"]})
        if hit["status"] != "found":
            print(hit["status"], q[:65], urls[:1])
    counts = Counter(v["status"] for v in proofs.values())
    print(counts, flush=True)
    save(report, {"counts": counts, "claims": proofs, "quotes": quotes})


if __name__ == "__main__":
    main()

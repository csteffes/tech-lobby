#!/usr/bin/env python3
"""Merge data/evidence/*.json into data/evidence.json.

A record is published only when it passes the rules in docs/evidence-schema.md and,
when data/quote-report.json exists, every quote in it was found in a cited source.
Records marked review are held back. Everything dropped is listed in
data/evidence-rejected.json with the reason.
"""
import glob
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ISSUES = {i["slug"] for i in json.load(open(os.path.join(ROOT, "data/issues.json")))}
CONF = {"verified", "reported", "estimate"}
DATE = re.compile(r"^\d{4}(-\d{2}(-\d{2})?)?$|^unknown$|^$")
KINDS = ["entities", "positions", "objectives", "comparisons", "relationships", "disagreements",
         "timelines", "provisions", "burdens", "moves", "events"]

report_path = os.path.join(ROOT, "data/quote-report.json")
REPORT = json.load(open(report_path))["quotes"] if os.path.exists(report_path) else None


def quotes_in(rec):
    out = []

    def walk(o):
        if isinstance(o, dict):
            for k, v in o.items():
                if k in ("quote", "requestQuote", "excerpt") and isinstance(v, str) and v.strip():
                    out.append(v)
                else:
                    walk(v)
        elif isinstance(o, list):
            for v in o:
                walk(v)
    walk(rec)
    return out


def urls_in(rec):
    out = []

    def walk(o):
        if isinstance(o, dict):
            if isinstance(o.get("url"), str):
                out.append(o["url"])
            for v in o.values():
                walk(v)
        elif isinstance(o, list):
            for v in o:
                walk(v)
    walk(rec)
    return out


def sources_ok(sources):
    return isinstance(sources, list) and len(sources) > 0 and all(
        isinstance(s, dict) and str(s.get("url", "")).startswith("http") for s in sources)


def check(kind, r):
    if not isinstance(r, dict):
        return "not an object"
    if r.get("review"):
        return "held for review"
    if kind != "comparisons" and not sources_ok(r.get("sources")) and kind not in ("timelines", "provisions", "burdens"):
        return "missing source"
    if "confidence" in r and r["confidence"] not in CONF:
        return f"bad confidence {r.get('confidence')}"
    if "date" in r and r["date"] is not None and not DATE.match(str(r["date"])):
        return f"bad date {r.get('date')}"
    if kind in ("positions", "objectives", "comparisons", "disagreements", "provisions") and r.get("issue") not in ISSUES:
        return f"unknown issue {r.get('issue')}"
    if kind == "positions":
        if r.get("stance") not in ("support", "oppose", "conditional", "mixed", "no-position"):
            return "bad stance"
        if "proposal" in r and not re.fullmatch("[a-z0-9]+(-[a-z0-9]+)*", str(r["proposal"])):
            return "bad proposal"
        if not r.get("summary"):
            return "missing summary"
    if kind == "objectives":
        if r.get("textOutcome") not in ("adopted", "partial", "rejected", "withdrawn", "pending", "unknown"):
            return "bad textOutcome"
        if not r.get("id") or not r.get("request"):
            return "missing id or request"
    if kind == "comparisons":
        for side in ("left", "right"):
            s = r.get(side) or {}
            if not s.get("text") or not sources_ok([s.get("source")]):
                return f"comparison {side} incomplete"
    if kind == "relationships":
        if not r.get("from") or not r.get("to") or not r.get("kind"):
            return "relationship incomplete"
        if r.get("amount") is not None and not isinstance(r["amount"], (int, float)):
            return "bad amount"
    if kind == "timelines":
        ev = r.get("events") or []
        if not ev:
            return "timeline has no events"
        for e in ev:
            if not sources_ok(e.get("sources")):
                return "timeline event missing source"
            if e.get("confidence") not in CONF:
                return "timeline event bad confidence"
    if kind == "provisions":
        steps = r.get("steps") or []
        if not steps or any(not sources_ok(s.get("sources")) for s in steps):
            return "provision step missing source"
    if kind == "burdens":
        if not sources_ok(r.get("sources")) or not r.get("bill"):
            return "burden missing source or bill"
        if not r.get("caseFor") or not r.get("caseAgainst"):
            return "burden needs both the case for and the case against"
    if kind == "moves":
        if r.get("direction") not in ("government-to-industry", "industry-to-government") or not r.get("person"):
            return "move incomplete"
    if kind == "events":
        if not r.get("id") or not r.get("title") or not DATE.match(str(r.get("date", ""))):
            return "event incomplete"
    if kind == "entities" and (not r.get("slug") or not r.get("name")):
        return "entity incomplete"

    if REPORT is not None and kind == "provisions":
        kept = []
        for step in r.get("steps") or []:
            excerpt = step.get("excerpt")
            if isinstance(excerpt, str) and excerpt.strip():
                hit = REPORT.get(excerpt)
                if not hit or hit["status"] != "found":
                    continue
            kept.append(step)
        if not kept:
            return "no provision step with a verified excerpt"
        r["steps"] = kept
    if REPORT is not None:
        for q in quotes_in(r):
            hit = REPORT.get(q)
            if hit is None:
                return "quote not checked"
            if hit["status"] != "found":
                return f"quote {hit['status']}: {q[:70]}"
    return None


def main():
    merged = {k: [] for k in KINDS}
    rejected = []
    seen = set()
    files = sorted(glob.glob(os.path.join(ROOT, "data/evidence/*.json")))
    for path in files:
        doc = json.load(open(path))
        name = os.path.basename(path)
        for kind in KINDS:
            for rec in doc.get(kind, []) or []:
                why = check(kind, rec)
                key = json.dumps(rec, sort_keys=True)
                if key in seen:
                    why = why or "duplicate"
                if why:
                    rejected.append({"file": name, "kind": kind, "reason": why,
                                     "label": rec.get("id") or rec.get("slug") or rec.get("person") or
                                     f"{rec.get('entity', '')} {rec.get('issue', '')}".strip()})
                    continue
                seen.add(key)
                rec = dict(rec)
                rec["_file"] = name
                merged[kind].append(rec)

    # Keep separate proposals under the same issue. Silence about a topic on
    # a later page is not evidence of a change to a documented position.
    latest = {}
    for p in merged["positions"]:
        if p["stance"] == "no-position":
            continue
        k = (p["entity"], p["issue"], p.get("proposal", ""))
        if k not in latest or str(p.get("date", "")) > str(latest[k].get("date", "")):
            latest[k] = p
    merged["latestPositions"] = [latest[k] for k in sorted(latest)]
    merged["meta"] = {
        "files": [os.path.basename(f) for f in files],
        "quotesChecked": REPORT is not None,
        "counts": {k: len(merged[k]) for k in KINDS},
        "rejected": len(rejected),
    }
    json.dump(merged, open(os.path.join(ROOT, "data/evidence.json"), "w"), indent=1, ensure_ascii=False)
    json.dump(rejected, open(os.path.join(ROOT, "data/evidence-rejected.json"), "w"), indent=1, ensure_ascii=False)
    print(json.dumps(merged["meta"], indent=1))
    from collections import Counter
    print(Counter(r["reason"].split(":")[0] for r in rejected).most_common(20))


if __name__ == "__main__":
    main()

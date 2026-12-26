"""Trace AI bill text through other legislation and between versions.

For every section of every AI bill, compares runs of eight words against every section of
the other AI bills and the large vehicles (defense authorization, reconciliation). Writes:
  data/migrations.json  bills whose text reappears in another bill
  data/versions.json    section-level changes between consecutive versions of a bill
Boilerplate (short titles, definitions borrowed from the U.S. Code, clerical clauses) is
down-weighted by ignoring eight-word runs that occur in more than six different bills.
"""

from __future__ import annotations

import difflib
import json
import os
import re
import xml.etree.ElementTree as ET
import zipfile
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = Path(os.environ.get("CONGRESS_CACHE", ROOT / ".cache" / "congress"))
N = 8
MIN_SHARE = 0.35
MIN_RUNS = 60
WORD = re.compile(r"[a-z0-9]+(?:[.'’-][a-z0-9]+)*")

VERSION_ORDER = ["ih", "is", "rh", "rs", "pcs", "eh", "es", "rds", "rfs", "rfh", "eah", "eas", "enr"]
VERSION_NAME = {
    "ih": "Introduced in House", "is": "Introduced in Senate", "rh": "Reported in House", "rs": "Reported in Senate",
    "eh": "Passed House", "es": "Passed Senate", "enr": "Enrolled", "rds": "Received in Senate", "rfs": "Referred in Senate",
    "rfh": "Referred in House", "pcs": "Placed on Senate calendar", "eah": "House amendment", "eas": "Senate amendment",
}


def text_of(node: ET.Element) -> str:
    """Section text without strikethrough: committee prints mark deleted text."""
    if node.get("changed") == "deleted" or node.get("reported-display-style") == "strikethrough":
        return node.tail or ""
    parts = [node.text or ""]
    for child in node:
        parts.append(" ")
        parts.append(text_of(child))
    parts.append(node.tail or "")
    return "".join(parts)


def tidy(value: str) -> str:
    value = re.sub(r"\s+", " ", value).strip()
    return re.sub(r"\s+([,.;:)])", r"\1", value)


def sections(xml: bytes) -> list[dict]:
    root = ET.fromstring(re.sub(rb"<!DOCTYPE[^>]*>", b"", xml))
    found = []

    def walk(node: ET.Element, trail: tuple[str, ...]) -> None:
        if node.get("changed") == "deleted" or node.get("reported-display-style") == "strikethrough":
            return
        if node.tag == "section":
            enum = tidy("".join(node.find("enum").itertext())) if node.find("enum") is not None else ""
            header = tidy("".join(node.find("header").itertext())) if node.find("header") is not None else ""
            body = tidy(text_of(node).removesuffix(node.tail or ""))
            found.append({"enum": enum.rstrip("."), "header": header, "text": body, "trail": trail})
            return
        extra = ()
        if node.tag in ("title", "subtitle", "part", "chapter", "division"):
            header = node.find("header")
            if header is not None:
                extra = (tidy("".join(header.itertext())),)
        for child in node:
            walk(child, trail + extra)

    for body in root.iter("legis-body"):
        if body.get("changed") == "deleted" or body.get("reported-display-style") == "strikethrough":
            continue
        walk(body, ())
    return found


def runs(text: str) -> set[int]:
    words = WORD.findall(text.lower())
    return {hash(tuple(words[i : i + N])) for i in range(len(words) - N + 1)}


def substantive(section: dict) -> bool:
    return not re.fullmatch(r"(short titles?.*|table of contents.*|definitions?|severability|effective date)", section["header"].strip(), re.I)


def load(bills: list[dict]) -> dict[str, dict[str, list[dict]]]:
    wanted = {b["slug"] for b in bills}
    library: dict[str, dict[str, list[dict]]] = defaultdict(dict)
    for session in (1, 2):
        for kind in ("hr", "s"):
            with zipfile.ZipFile(CACHE / f"tx-119-{session}-{kind}.zip") as archive:
                for name in archive.namelist():
                    match = re.search(r"BILLS-119([a-z]+)(\d+)([a-z]+)\d*\.xml", name)
                    if not match or f"{match[1]}{match[2]}" not in wanted:
                        continue
                    try:
                        library[f"{match[1]}{match[2]}"][match[3]] = sections(archive.read(name))
                    except ET.ParseError as error:
                        print("skip", name, error)
    return library


def order(version: str) -> int:
    return VERSION_ORDER.index(version) if version in VERSION_ORDER else 99


def text_url(slug: str, version: str) -> str:
    return f"https://www.govinfo.gov/content/pkg/BILLS-119{slug}{version}/html/BILLS-119{slug}{version}.htm"


def main() -> None:
    bills = json.loads((ROOT / "data" / "bills.json").read_text())["bills"]
    info = {b["slug"]: b for b in bills}
    library = load(bills)
    print("bills with text", len(library))

    owners: dict[int, set[str]] = defaultdict(set)
    index: dict[int, list[tuple[str, str, int]]] = defaultdict(list)
    cached: dict[tuple[str, str, int], set[int]] = {}
    for slug, versions in library.items():
        for version, items in versions.items():
            for position, section in enumerate(items):
                grams = runs(section["text"])
                cached[(slug, version, position)] = grams
                for gram in grams:
                    owners[gram].add(slug)
    common = {gram for gram, slugs in owners.items() if len(slugs) > 6}
    for key, grams in cached.items():
        for gram in grams - common:
            index[gram].append(key)

    migrations = []
    for slug, versions in library.items():
        if info[slug]["vehicle"]:
            continue
        # Compare every version; keep the best match per destination version.
        for version, items in versions.items():
            own = {p: cached[(slug, version, p)] - common for p, s in enumerate(items) if substantive(s)}
            total = sum(len(g) for g in own.values())
            if total < MIN_RUNS:
                continue
            hits: dict[tuple[str, str], dict[int, dict[int, int]]] = defaultdict(lambda: defaultdict(lambda: defaultdict(int)))
            for position, grams in own.items():
                for gram in grams:
                    for other, other_version, other_position in index[gram]:
                        if other != slug:
                            hits[(other, other_version)][position][other_position] += 1
            for (other, other_version), by_section in hits.items():
                matched = 0
                pairs = []
                for position, destinations in by_section.items():
                    grams = own[position]
                    covered = set().union(*(grams & cached[(other, other_version, d)] for d in destinations))
                    matched += len(covered)
                    best = max(destinations, key=destinations.get)
                    share = len(covered) / max(1, len(grams))
                    if share >= 0.3 and len(covered) >= 25:
                        source, target = items[position], library[other][other_version][best]
                        pairs.append(
                            {
                                "from": f"Sec. {source['enum']}. {source['header']}".strip(),
                                "to": f"Sec. {target['enum']}. {target['header']}".strip(),
                                "toTrail": list(target["trail"]),
                                "share": round(share, 3),
                                "fromText": source["text"][:3500],
                                "toText": target["text"][:3500],
                                "size": len(covered),
                            }
                        )
                share = matched / total
                if (share >= MIN_SHARE and matched >= MIN_RUNS) or any(p["share"] >= 0.6 and p["size"] >= 150 for p in pairs):
                    migrations.append(
                        {
                            "from": slug, "fromVersion": version, "to": other, "toVersion": other_version,
                            "share": round(share, 3), "matchedRuns": matched, "totalRuns": total,
                            "sections": sorted(pairs, key=lambda p: -p["size"])[:6],
                        }
                    )

    # One record per (from, to): strongest version pairing, plus which versions of the target carry it.
    grouped: dict[tuple[str, str], list[dict]] = defaultdict(list)
    for item in migrations:
        grouped[(item["from"], item["to"])].append(item)
    result = []
    for (source, target), items in grouped.items():
        best = max(items, key=lambda i: (i["share"], i["matchedRuns"]))
        carried = sorted({i["toVersion"] for i in items}, key=order)
        first, second = info[source], info[target]
        companion = any(r["slug"] == target for r in first["related"]) or first["title"].lower() == second["title"].lower()
        result.append(
            {
                **best,
                "fromLabel": first["label"], "fromTitle": first["title"], "fromIntroduced": first["introduced"],
                "toLabel": second["label"], "toTitle": second["title"], "toIntroduced": second["introduced"], "toStage": second["stage"],
                "toVehicle": second["vehicle"],
                "carriedIn": [{"code": v, "name": VERSION_NAME.get(v, v), "url": text_url(target, v)} for v in carried],
                "absentFrom": [
                    {"code": v, "name": VERSION_NAME.get(v, v), "url": text_url(target, v)}
                    for v in sorted(library[target], key=order)
                    if v not in carried
                ],
                "fromUrl": text_url(source, best["fromVersion"]),
                "toUrl": text_url(target, best["toVersion"]),
                "companion": companion,
            }
        )
    # Same pair in both directions: keep the direction that runs forward in time.
    keep = {}
    for item in sorted(result, key=lambda i: -i["share"]):
        pair = tuple(sorted((item["from"], item["to"])))
        forward = (item["fromIntroduced"] or "") <= (item["toIntroduced"] or "")
        if pair not in keep or (forward and not keep[pair][1] and item["share"] >= MIN_SHARE):
            keep[pair] = (item, forward)
    result = sorted((i for i, _ in keep.values()), key=lambda i: (not i["toVehicle"], i["companion"], -i["share"]))
    (ROOT / "data" / "migrations.json").write_text(json.dumps(result, ensure_ascii=False))
    print("migrations", len(result), "into vehicles", sum(i["toVehicle"] for i in result))

    changes = {}
    for slug, versions in library.items():
        if info[slug]["vehicle"] or len(versions) < 2:
            continue
        ordered = sorted(versions, key=order)
        steps = []
        for before, after in zip(ordered, ordered[1:]):
            old, new = versions[before], versions[after]
            if [s["text"] for s in old] == [s["text"] for s in new]:
                continue
            entries, used = [], set()
            for section in new:
                match, score = None, 0.0
                for i, candidate in enumerate(old):
                    if i in used:
                        continue
                    same_header = candidate["header"].lower() == section["header"].lower() and section["header"]
                    ratio = 0.9 if same_header else difflib.SequenceMatcher(None, candidate["text"][:1500], section["text"][:1500], autojunk=False).quick_ratio() * 0.85
                    if ratio > score and (same_header or ratio > 0.68):
                        match, score = i, ratio
                name = f"Sec. {section['enum']}. {section['header']}".strip()
                if match is None:
                    entries.append({"kind": "added", "section": name, "before": None, "after": section["text"][:5000]})
                else:
                    used.add(match)
                    if WORD.findall(old[match]["text"].lower()) != WORD.findall(section["text"].lower()):
                        entries.append({"kind": "changed", "section": name, "before": old[match]["text"][:5000], "after": section["text"][:5000]})
            for i, section in enumerate(old):
                if i not in used:
                    entries.append({"kind": "removed", "section": f"Sec. {section['enum']}. {section['header']}".strip(), "before": section["text"][:5000], "after": None})
            if entries:
                steps.append(
                    {
                        "from": before, "fromName": VERSION_NAME.get(before, before), "fromUrl": text_url(slug, before),
                        "to": after, "toName": VERSION_NAME.get(after, after), "toUrl": text_url(slug, after),
                        "sections": entries[:14], "more": max(0, len(entries) - 14),
                    }
                )
        if steps:
            changes[slug] = steps
    (ROOT / "data" / "versions.json").write_text(json.dumps(changes, ensure_ascii=False))
    print("bills with text changes", len(changes))


if __name__ == "__main__":
    main()

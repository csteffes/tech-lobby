#!/usr/bin/env python3
"""Resolve signed LD-203 histories independently of campaign or lobbying dollars."""
from __future__ import annotations

import argparse
import io
import json
import re
import zipfile
from collections import defaultdict
from datetime import date, datetime, timedelta
from decimal import Decimal
from pathlib import Path

if __package__:
    from .build_network_evidence import clean_text, key
    from .lda_calendar import as_of
    from .lda_history import check_contributions
    from .lda_house import parse, signed
    from .lda_sources import CACHE, save
    from .source_io import fetch
else:
    from build_network_evidence import clean_text, key
    from lda_calendar import as_of
    from lda_history import check_contributions
    from lda_house import parse, signed
    from lda_sources import CACHE, save
    from source_io import fetch

DATA = Path(__file__).resolve().parents[1] / "data"
SOURCE = "https://disclosurespreview.house.gov/data/LC/"
MANIFEST = SOURCE + "LcSearchPastFilings.json"


def eligible(cutoff):
    for year in range(2025, cutoff.year + 1):
        for n, name in enumerate(("MidYear", "YearEnd"), 1):
            due = date(year + (n == 2), 7 if n == 1 else 1, 30)
            while due.weekday() >= 5:
                due += timedelta(days=1)
            if cutoff >= due + timedelta(days=7):
                yield f"{year}-h{n}", f"{year}_{name}_XML.zip"


def read_sources(cutoff, offline):
    def read(name):
        return fetch(SOURCE + name, offline=offline, cache=CACHE / "LC", max_bytes=100_000_000)
    manifest, _ = read("LcSearchPastFilings.json")
    available = {r["file"] for r in json.loads(manifest)}
    for pid, file in eligible(cutoff):
        if file not in available:
            raise ValueError("Missing House contribution archive " + file)
        raw, meta = read(file)
        yield pid, raw, meta


def extract(doc, period, member):
    def field(name):
        return clean_text(doc.findtext(name))
    kind = field("filerType")
    if kind not in ("O", "L") or field("reportYear") != period[:4] or field("reportType") != ("MM" if period.endswith("1") else "YY"):
        raise ValueError("Unexpected contribution form " + member)
    registrant = field("organizationName")
    name = registrant if kind == "O" else " ".join(filter(None, [field("lobbyist" + k) for k in ("FirstName", "MiddleName", "LastName", "Suffix")]))
    items = []
    for c in doc.findall("contributions/contribution"):
        amount = clean_text(c.findtext("amount")).replace(",", "").replace("$", "")
        value = Decimal(amount) if amount and re.fullmatch(r"-?\d+(?:\.\d+)?", amount) else None
        items.append(dict(type=clean_text(c.findtext("type")), contributor=clean_text(c.findtext("contributorName")),
                          payee=clean_text(c.findtext("payeeName")), honoree=clean_text(c.findtext("recipientName")),
                          date=clean_text(c.findtext("date")), amount=float(value) if value is not None else None))
    return dict(periodId=period, houseDocument=member[:-4], registrantId=field("senateRegID"),
                houseRegId=field("houseRegID"), registrant=registrant, filer=name,
                role="organization" if kind == "O" else "lobbyist", postedLocal=signed(doc).isoformat(),
                amended=field("amendment").lower() == "true", replaces=[],
                noContributions=field("noContributions").lower() == "true",
                pacs=[clean_text(p.text) for p in doc.findall("pacs/pac/name") if clean_text(p.text)], items=items)


def latest_reports(rows):
    groups = defaultdict(list)
    for r in rows:
        # House ZIPs lack a stable individual ID. Never combine people from
        # different registrants or collapse two unamended filings by name.
        person = key(r["filer"]) if r["role"] == "lobbyist" else None
        groups[r["periodId"], r["registrantId"], r["houseRegId"], r["role"], person].append(r)
    accepted, held = [], []
    for group in groups.values():
        group.sort(key=lambda r: r["postedLocal"])
        latest = group[-1]
        if (not latest["filer"] or sum(not r["amended"] for r in group) != 1 or group[0]["amended"]
                or len({r["postedLocal"] for r in group}) != len(group)
                or latest["noContributions"] == bool(latest["items"])):
            held.extend(r["houseDocument"] for r in group)
            continue
        accepted.append({**latest, "replaces": [r["houseDocument"] for r in group[:-1]]})
    return accepted, held


def build(offline=False):
    snap = json.loads((DATA / "snapshot.json").read_text())
    # Bind evidence to the firm or in-house registrant by ID AND name.
    # A lobbying client does not own an outside registrant's payments.
    names = {(str(r["registrantId"]), key(r["registrantName"])) for r in snap["filings"] if r.get("registrantId")}
    cutoff = as_of()
    periods, reports, queue = [], [], {}
    checks = []
    for pid, raw, meta in read_sources(cutoff, offline):
        checks.append(meta["checkedAt"])
        selected = []
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            members = archive.namelist()
            if not members or len(members) != len(set(members)):
                raise ValueError("Empty or ambiguous LD-203 archive")
            for name in members:
                doc, _ = parse(archive.read(name))
                identity = clean_text(doc.findtext("senateRegID")), key(doc.findtext("organizationName"))
                if identity not in names or signed(doc).date() > cutoff:
                    continue
                selected.append(extract(doc, pid, name))
        latest, held = latest_reports(selected)
        if not latest:
            raise ValueError("No LD-203 records matched any registrant")
        queue[pid] = held
        periods.append(dict(id=pid, archive=meta["url"], sha256=meta["sha256"], forms=len(members),
                            matchedReports=len(latest), held=len(held), matchedVersions=len(selected)))
        reports.extend(latest)
    output = DATA / "ld203.json"
    previous = json.loads(output.read_text()) if output.exists() else {"reports": [], "periods": []}
    check_contributions(previous, reports, queue)
    reports.sort(key=lambda r: (r["postedLocal"], r["houseDocument"]), reverse=True)
    save(CACHE / "LC" / "held.json", queue)
    save(output, dict(checkedAt=min(checks), throughPeriod=periods[-1]["id"], source=MANIFEST,
                      periods=periods, reports=reports))
    print(f"LD-203: {len(reports)} unique effective reports, {sum(map(len, queue.values()))} held")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--offline", action="store_true")
    build(parser.parse_args().offline)

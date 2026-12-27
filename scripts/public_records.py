"""Build linkable federal submissions, OIRA meetings, annual returns and monitored source indexes."""
from __future__ import annotations

import argparse
import csv
import html
import io
import json
import re
import subprocess
import urllib.parse
import zipfile
from collections import defaultdict
from datetime import datetime

from regulations import comments
from returns import returns, byte_range, directory, unpack
from source_io import CACHE, DATA, atomic, digest, fetch, read, save

NITRD = "https://www.nitrd.gov/data-tables/rfi-90fr9088/responses.txt"
REGINFO = "https://www.reginfo.gov"
RIN = "0694-AJ90"
GATES = "https://www.gatesfoundation.org/wp-json/gfo/v1/grants-report"
CA = "https://www.sos.ca.gov/campaign-lobbying/helpful-resources/raw-data-campaign-finance-and-lobbying-activity"
BILLS = "https://downloads.leginfo.legislature.ca.gov/"

# Reviewed against the signatory and body, including the two versions of
# Pair Team's submission. A changed PDF must be read again before reuse.
SUBMISSION_REVIEW = {
    "PhRMA-AI-RFI-2025": ("Pharmaceutical Research and Manufacturers of America (PhRMA)",
        "Industry/professional/scientific association", "e0b2f16df80ecebd3c6d589513a638478ee7e8f06e848c4e764bed599c0db528"),
    "AI-RFI-2025-1344": ("Wiley", "Private sector",
        "216416c76bf4714364d36e79657e38136c3a31421e416ff48f0e9c14359c62e7"),
    "Nate-Favini-AI-RFI-2025": ("Pair Team", "Private sector",
        "28df129d318c272cf4045389d83bdc86478391f8df45fc3d6e6d52d37f346596"),
    "Nathan-Favini-AI-RFI-2025": (None, None,
        "6bef64705fc4151fa79ff23244eb8c76468f1ad737a21fe5d9f4681de4d75f9e"),
}


def key(name):
    return re.sub("[^a-z0-9]", "", name.lower().replace("&", " and "))


def submissions(offline):
    raw, meta = fetch(NITRD, offline=offline, validate=json.loads)
    rows = json.loads(raw)["data"]
    names = defaultdict(set)
    current = read(DATA / "snapshot.json")
    for org in current["companies"]:
        names[key(org["name"])].add(org["slug"])
    for report in current["filings"]:
        names[key(report["clientName"])].add(report["companySlug"])
    known = {s["url"].split("#")[0]: r["entity"] for r in read(DATA / "evidence.json")["positions"]
             for s in r["sources"] if s["url"].startswith("https://files.nitrd.gov/90-fr-9088/") and not r.get("review")}
    results, leads, urls, verified = {}, [], set(), {}
    for r in rows:
        sector, rid, url = r["RespondentType"], r["DocumentID"], r["FileURL"]
        name = r["Respondent"].strip()
        if rid in SUBMISSION_REVIEW:
            name, sector, expected = SUBMISSION_REVIEW[rid]
            if url != f"https://files.nitrd.gov/90-fr-9088/{rid}.pdf" or rid in verified:
                raise ValueError("Reviewed agency document identity changed")
            raw_pdf, proof = fetch(url, offline=offline, cache=CACHE / "submissions")
            if digest(raw_pdf) != expected:
                raise ValueError(f"Review changed submission {rid}")
            verified[rid] = dict(url=url, sha256=expected, indexedName=r["Respondent"],
                                 indexedSector=r["RespondentType"], checkedAt=proof["checkedAt"])
            if name is None:
                continue
        if sector == "Individual":
            continue
        if sector not in ("Private sector", "Non-profit", "Industry/professional/scientific association",
                           "Academia", "Non-federal government"):
            raise ValueError("Unrecognized respondent category")
        if (not url.startswith("https://files.nitrd.gov/90-fr-9088/") or not url.lower().endswith(".pdf")
                or url in urls or rid in results or not rid):
            raise ValueError("Invalid or duplicated submission")
        urls.add(url)
        obj = dict(id=rid, name=name, sector=sector, url=url, reviewed=known.get(url))
        results[rid] = obj
        possible = names["phrma" if rid == "PhRMA-AI-RFI-2025" else key(name)]
        if possible:
            leads.append({**obj, "candidates": sorted(possible)})
    if len(results) < 600 or set(verified) != set(SUBMISSION_REVIEW):
        raise ValueError("Submission coverage loss")
    save(CACHE / "submission-review.json", leads)
    return dict(source=meta, examined=len(rows), reviewedFiles=verified, matched=sum(len(r["candidates"]) == 1 for r in leads),
                records=sorted(results.values(), key=lambda r: r["name"].casefold()))


def clean(value):
    return " ".join(html.unescape(re.sub("<[^>]+>", " ", value)).split())


def meetings(offline):
    url = REGINFO + "/public/do/eom12866SearchResults?pubId=&rin=" + RIN + "&viewRule=true"
    raw, meta = fetch(url, offline=offline)
    result = {}
    for row in re.findall(r"<tr\b[^>]*>(.*?)</tr>", raw.decode(), re.S | re.I):
        link = re.search(r'href="(/public/do/viewEO12866Meeting\?[^"]+)"', row)
        if not link:
            continue
        href = html.unescape(link[1])
        params = urllib.parse.parse_qs(urllib.parse.urlsplit(href).query)
        ident = params["meetingId"][0]
        if params["rin"] != [RIN] or not ident.isdigit() or ident in result:
            raise ValueError("Unexpected meeting identity")
        cells = [clean(c) for c in re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)]
        dt = datetime.strptime(cells[0], "%m/%d/%Y %I:%M %p")
        detail, proof = fetch(REGINFO + href, offline=offline)
        content = detail.decode(errors="replace")
        def field(name):
            m = re.search(r'for=["\']?' + name + r'["\']?>[^<]+</label>([^<]+)', content)
            return clean(m[1]) if m else ""
        if field("meetingDate") != cells[0]:
            raise ValueError("Meeting source mismatch")
        materials = sorted(set(REGINFO + s for s in re.findall(r'(/public/do/eoDownloadDocument\?[^"]*?documentID=\d+)', content)))
        result[ident] = dict(id=ident, date=dt.date().isoformat(), agency=cells[1], title=cells[2],
                             stage=cells[3], status=cells[4], requester=field("requestor"), client=field("requestorClient"),
                             materials=materials, url=proof["url"], sha256=proof["sha256"])
    if not {"813873", "944023"} <= result.keys():
        raise ValueError("OIRA inventory incomplete")
    # Only this specific client, registrant and rule have been reviewed together.
    row = result["813873"]
    if key(row["requester"]) != "tibercreekgroup" or key(row["client"]) != "nvidia":
        raise ValueError("Recheck the NVIDIA meeting attribution")
    return dict(source=meta, rin=RIN, records=list(result.values()))


def grants(offline):
    raw, meta = fetch(GATES, offline=offline)
    fp = io.StringIO(raw.decode("utf-8-sig"))
    edition = next(csv.reader(fp))[0]
    rows = {}
    for r in csv.DictReader(fp):
        rid = r["GRANT ID"]
        if not rid or rid in rows:
            raise ValueError("Invalid or duplicate grant identifier")
        rows[rid] = r
    gifts = read(DATA / "nonprofit-gifts.json")
    approved = {gifts["sources"][gift["sources"][0]]["url"].split("/")[-1].upper(): gift
                for gift in gifts["gifts"] if gift["id"].startswith("code-org-gates-")}
    leads = []
    for ident in sorted(set(approved) | {r for r, value in rows.items() if key(value["GRANTEE"]) == "codeorg"}):
        source, entry = rows.get(ident), approved.get(ident)
        if (not entry or not source or source["DATE COMMITTED"] != entry["date"]
                or float(source["AMOUNT COMMITTED"]) != entry["amount"] or key(source["GRANTEE"]) != "codeorg"):
            leads.append({"id": ident, "source": source, "prior": entry})
    save(CACHE / "grants-review.json", leads)
    return dict(source=meta, edition=edition, examined=len(rows), pending=len(leads),
                records=[r for r in rows if key(rows[r]["GRANTEE"]) == "codeorg"])


def california(offline):
    """Pilot inventories only. Never add state facts to federal rankings."""
    source, meta = fetch(CA, offline=offline)
    export = "https://campaignfinance.cdn.sos.ca.gov/dbwebexport.zip"
    if export.encode() not in source:
        raise ValueError("CAL-ACCESS source changed. Review crosswalk before continuing.")
    index, info = fetch(BILLS, offline=offline)
    sessions = sorted(set(re.findall(r'href="(pubinfo_\d{4}\.zip)"', index.decode())))
    if not sessions:
        raise ValueError("California session inventory missing")
    links = [(date, name) for name, date in re.findall(
        r'href="(pubinfo_daily_\w+.zip)"[^<]*</a></td><td[^>]*>([0-9: -]+)</td>', index.decode())]
    if not links:
        raise ValueError("Missing state bill deltas")
    day, name = max(links)
    delta, snapshot = fetch(BILLS + name, offline=offline)
    with zipfile.ZipFile(io.BytesIO(delta)) as z:
        if z.testzip() or "BILL_TBL.dat" not in z.namelist():
            raise ValueError("Incomplete CA bill archive")
    cache = CACHE / "state"
    path = cache / "inventory.json"
    if offline:
        tables = read(path)
        if not tables or any(digest((cache / m["sha256"]).read_bytes()) != m["sha256"] for m in tables):
            raise ValueError("Missing state archive")
    else:
        head = subprocess.check_output(["curl", "-fsSLI", "--proto", "=https", "--retry", "2",
                                        "--max-time", "30", export]).decode()
        size = int(re.findall(r"(?im)^content-length: (\d+)", head)[-1])
        tail = byte_range(export, "-120000", 121000)
        tables = []
        with directory(size, tail) as z:
            for table in ("CVR2_LOBBY_DISCLOSURE", "LOBBYING_CHG_LOG", "LOBBY_AMENDMENTS"):
                member = z.getinfo(f"CalAccess/DATA/{table}_CD.TSV")
                start = member.header_offset
                blob = byte_range(export, f"{start}-{start+member.compress_size+1024}", member.compress_size+2000)
                raw = unpack(member, blob)
                if raw.count(b"\n") < 2 or b"\t" not in raw:
                    raise ValueError("Changed CAL-ACCESS format")
                sha = digest(raw)
                atomic(cache / sha, raw)
                tables.append(dict(table=table, sha256=sha, columns=digest(raw.split(b"\n", 1)[0]),
                                   lines=raw.count(b"\n")))
        save(path, tables)
    return dict(source=meta, export=export, bills=info, sessions=sessions, tables=tables,
                billDelta=snapshot, billPublished=day.strip())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--group", choices=["annual", "records", "comments"])
    args = parser.parse_args()
    path = DATA / "public-records.json"
    state = read(path, {})
    if args.group in (None, "records"):
        state["submissions"] = submissions(args.offline)
        state["meetings"] = meetings(args.offline)
    if args.group in (None, "comments"):
        state["comments"] = comments(args.offline, state.get("comments", {}))
    if args.group in (None, "annual"):
        state["grants"] = grants(args.offline)
        state["california"] = california(args.offline)
        tax = returns(args.offline)
        save(DATA / "tax-returns.json", tax)
    save(path, state)
    for label, value in state.items():
        print(label, len(value.get("records", [])), value.get("status", ""))


if __name__ == "__main__":
    main()

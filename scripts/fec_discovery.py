"""Campaign discovery. Candidates, bundling credits and LD-203 matches never increase payments."""

from __future__ import annotations

import csv
import json
import re
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path

if __package__:
    from .fec_schedule import cents
    from .fec_sources import BULK, download_list, request, write_json
else:
    from fec_schedule import cents
    from fec_sources import BULK, download_list, request, write_json

DATA = Path(__file__).resolve().parents[1] / "data"


def check(sources):
    """Storage-light check between full reconciliations. A HEAD does not refresh a source date."""
    state = {}
    for name in download_list(sources.cycle):
        meta = sources.cache / (name + ".json")
        prior = json.loads(meta.read_text()) if meta.is_file() else {}
        if sources.offline:
            sources.bulk(name)
            state[name] = dict(status="cached", sourceDate=prior["sourceDate"])
            continue
        with request(BULK + str(sources.cycle) + "/" + name, method="HEAD") as response:
            tag = response.headers.get("ETag")
            current = tag and tag == prior.get("etag") and prior.get("bytes") == int(response.headers["Content-Length"])
            state[name] = dict(status="unchanged" if current else "refresh needed",
                               etag=tag, lastModified=response.headers.get("Last-Modified"))
    write_json(sources.cache / "poll.json", dict(asOf=sources.cutoff, files=state))
    print(json.dumps(state))


def key(text):
    return re.sub("[^A-Z0-9]", "", (text or "").upper())


def company_key(text):
    return key(re.sub(r"\b(?:INC|LLC|CORP|CORPORATION|INCORPORATED|LTD|COMPANY|CO|THE)\b", "", text.upper()))


def date(value):
    for fmt in ("%d-%b-%y", "%m%d%Y", "%m/%d/%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(value, fmt).date().isoformat()
        except ValueError:
            pass
    return None


def image_url(link):
    match = re.search(r"_(\d+)\+", link)
    if not match:
        raise ValueError("Unrecognized FEC image")
    image = match[1]
    return f"https://docquery.fec.gov/pdf/{image[-3:]}/{image}/{image}.pdf"


def committee_leads(companies, committees, assigned, cycle):
    index = defaultdict(list)
    for profile in companies:
        index[company_key(profile["name"])].append(profile)
    for cid, row in committees.items():
        token = company_key(row[13])
        if cid in assigned or row[9] not in ("N", "Q") or len(token) < 4 or len(index[token]) != 1:
            continue
        profile = index[token][0]
        yield dict(status="Review only", slug=profile["slug"], category=profile["orgType"],
                   committeeId=cid, committee=row[1], connected=row[13],
                   form1=f"https://www.fec.gov/data/filings/?q_filer={cid}&form_type=F1",
                   source=f"https://www.fec.gov/data/committee/{cid}/?cycle={cycle}")


def corroborate(reports, committees, checks):
    """Organization's disclosed PAC + contributor + payee + date + amount, unique in both systems."""
    names, claims = defaultdict(set), defaultdict(list)
    for cid, row in committees.items():
        names[key(row[1])].add(cid)
    for report in reports:
        if report["role"] != "organization" or report["noContributions"]:
            continue
        pacs = {key(p) for p in report["pacs"]}
        for n, item in enumerate(report["items"], 1):
            donor = key(item["contributor"])
            if (item["type"].upper() != "FECA" or donor not in pacs or not donor or len(names[donor]) != 1
                    or not item["date"] or item["amount"] is None or not key(item["payee"])):
                continue
            cid = next(iter(names[donor]))
            claims[(cid, date(item["date"]), cents(item["amount"]), key(item["payee"]))].append(
                (report["houseDocument"], n))
    for k, matches in sorted(claims.items(), key=lambda pair: str(pair[0])):
        if len(matches) != 1 or len(checks.get(k, [])) != 1:
            continue
        document, entry = matches[0]
        file, transaction, recipient = checks[k][0]
        if not (file and transaction and recipient):
            continue
        yield dict(committeeId=k[0], file=file, transactionId=transaction, recipientId=recipient,
                   houseDocument=document, item=entry, status="Corroboration only")


def discover(sources, output, rows):
    def staged(name):
        path = output / name
        return json.loads((path if path.exists() else DATA / name).read_text())
    def bulk(stem):
        return rows(sources.bulk(f"{stem}{sources.cycle % 100:02}.zip"))
    def csv_rows(name):
        path = sources.bulk(name, BULK + "data.fec.gov/" + name)
        with path.open(encoding="latin-1") as handle:
            yield from csv.DictReader(handle)
    companies = staged("snapshot.json")["companies"]
    assigned = {cid for entity in staged("entities.json") for cid in entity["fec"]}
    committees = {r[0]: r for r in bulk("cm")}
    candidates = {r[0] for r in bulk("cn") if r[5] in ("H", "S")}
    leads = list(committee_leads(companies, committees, assigned, sources.cycle))
    potential = {r["committeeId"] for r in leads}
    if not companies or not candidates or not committees:
        raise ValueError("Incomplete FEC discovery inputs")
    checks, activity, totals, recipients = defaultdict(list), Counter(), Counter(), defaultdict(set)
    for row in bulk("pas2"):
        if row[5] != "24K" or row[19] == "X" or row[16] not in candidates:
            continue
        day, amount, cid = date(row[13]), cents(row[14]), row[0]
        if not day or not sources.start <= day <= min(sources.end, sources.cutoff):
            continue
        checks[cid, day, amount, key(row[7])].append((row[18], row[17], row[15]))
        if cid in potential:
            activity[cid] += 1
            totals[cid] += amount
            recipients[cid].add(row[16])

    filings = defaultdict(list)
    for r in csv_rows("lobbyist.csv"):
        cid, filed = r["Committee_Id"], date(r["Date_Filed"])
        if cid in potential | assigned and filed and filed <= sources.cutoff:
            filings[cid].append(dict(filed=filed, statement=r["Is_Lobbyist"], image=image_url(r["Link_Image"])))
    for row in leads:
        cid = row["committeeId"]
        row.update(checks=activity[cid], candidates=len(recipients[cid]), positive=totals[cid] > 0)
    leads.sort(key=lambda r: (not r["positive"], r["category"] not in ("tech-company", "tech-association"),
                             -r["checks"], r["committeeId"]))

    bundles = []
    for r in csv_rows("lobbyist_bundle.csv"):
        # Keep distinct quarterly and semiannual filings, including originals and amendments.
        # Only the underlying report identifies bundlers.
        end, received = date(r["Coverage_End_Date"]), date(r["Receipt_Date"])
        if not end or not received or not sources.start <= end <= sources.end or received > sources.cutoff:
            continue
        bundles.append(dict(committeeId=r["Committee_Id"], report=r["Report_Type"], received=received,
                            start=date(r["Coverage_Start_Date"]), end=end, image=image_url(r["Link_Image"]),
                            quarterly=r["Quarterly_Contribution"], semiannual=r["Semi_Annual_Contribution"],
                            status="Review only"))
    ld = staged("ld203.json")
    matched = list(corroborate(ld["reports"], committees, checks))
    state = dict(cycle=sources.cycle, asOf=sources.cutoff, files=sources.loaded, ldThrough=ld["throughPeriod"],
                 leads=leads, form1=filings, form3L=bundles, corroboration=matched)
    target = output if sources.cycle == 2026 else output / "elections" / str(sources.cycle)
    write_json(target / "fec-discovery.json", state, indent=None)
    print(f"{len(leads)} PAC leads, {sum(int(r['positive']) for r in leads)} positive screens, "
          f"{len(bundles)} 3L reports, {len(matched)} LD-203 confirmations. No payments added.")

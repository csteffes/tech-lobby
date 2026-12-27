"""IRS TEOS batch lookup. Publish only the reviewed filers and non-personal return fields."""
from __future__ import annotations

import contextlib
import tempfile
import re
import struct
import subprocess
import xml.etree.ElementTree as ET
import zipfile
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from source_io import CACHE, DATA, atomic, digest, fetch, read, save, today

IRS = "https://apps.irs.gov/pub/epostcard/990/xml/"
FILERS = {
    "933248564": ("americans-for-responsible-innovation", "americansforresponsibleinnovation"),
    "460858543": ("code-org", "codeorg"),
    "471052538": ("future-of-life-institute", "futureoflifeinstitute"),
    "412857315": ("public-first-action", "publicfirstaction"),
    "522336690": ("public-knowledge", "publicknowledge"),
}
STORE = CACHE / "irs"


def byte_range(url, bounds, limit):
    result = subprocess.run(["curl", "-fsSL", "--proto", "=https", "--retry", "3", "--max-time", "60",
                             "--range", bounds, "--max-filesize", str(limit), url], capture_output=True, check=True)
    if len(result.stdout) > limit:
        raise ValueError("Unexpected range size")
    return result.stdout


def unpack(member, blob):
    offset = 30 + sum(struct.unpack("<HH", blob[26:30]))
    if blob[:4] != b"PK\x03\x04" or member.file_size > 50_000_000 or member.compress_size > 20_000_000:
        raise ValueError("Unsafe archive member")
    payload = blob[offset:offset + member.compress_size]
    if member.compress_type == 9:
        from inflate64 import Inflater
        raw = Inflater().inflate(payload)
    elif member.compress_type == 8:
        raw = zlib.decompressobj(-15).decompress(payload, member.file_size + 1)
    elif member.compress_type == 0:
        raw = payload
    else:
        raise ValueError("Unsupported IRS compression")
    if len(raw) != member.file_size or zlib.crc32(raw) != member.CRC:
        raise ValueError("IRS member integrity failure")
    return raw


def decode(raw, row):
    if b"<!DOCTYPE" in raw:
        raise ValueError("Invalid public XML")
    doc = ET.fromstring(raw)
    for tag in doc.iter():
        tag.tag = tag.tag.split("}")[-1]
    header, body = doc.find("ReturnHeader"), doc.find("ReturnData")
    ein = header.findtext("Filer/EIN")
    name = header.findtext("Filer/BusinessName/BusinessNameLine1Txt", "")
    period = header.findtext("TaxPeriodEndDt", "")
    form = header.findtext("ReturnTypeCd", "")
    slug, legal = FILERS[row["EIN"]]
    if (ein != row["EIN"] or not re.sub("[^a-z]", "", name.lower()).startswith(legal)
            or period[:7].replace("-", "") != row["TAX_PERIOD"] or form != row["RETURN_TYPE"]
            or body.find("IRS" + form) is None):
        raise ValueError("Return identity mismatch for " + row["OBJECT_ID"])
    schedules = [n for n in ("C", "I") if body.find("IRS990Schedule" + n) is not None]
    amendment = any(x.tag in ("AmendedReturnInd", "AmendedReturn") and x.text in ("X", "1", "true")
                    for x in doc.iter())
    grants = []
    for source, tag, status in (("IRS990ScheduleI", "RecipientTable", "reported"),
                                ("IRS990PF", "GrantOrContributionPdDurYrGrp", "paid"),
                                ("IRS990PF", "GrantOrContriApprvForFutGrp", "approved")):
        for entry in body.findall(f"{source}//{tag}"):
            target = entry.findtext("RecipientEIN") or entry.findtext("EINOfRecipient")
            if not target:
                continue
            grants.append(dict(objectId=row["OBJECT_ID"], status=status, recipient=target,
                               amount=entry.findtext("CashGrantAmt") or entry.findtext("Amt"),
                               purpose=entry.findtext("PurposeOfGrantTxt") or entry.findtext("GrantOrContributionPurposeTxt")))
    obj = dict(slug=slug, name=name, ein=ein, period=period, form=form, schedules=schedules, amended=amendment,
               objectId=row["OBJECT_ID"], sha256=digest(raw), batch=row["XML_BATCH_ID"],
               url="https://apps.irs.gov/app/eos/details/?ein=" + ein)
    return obj, grants


@contextlib.contextmanager
def directory(size, tail):
    # Keep absolute offsets intact for ZIP64 locators without downloading the whole batch.
    with tempfile.TemporaryFile() as f:
        f.seek(size - len(tail))
        f.write(tail)
        with zipfile.ZipFile(f) as archive:
            yield archive


def batch(item, offline):
    batch_id, rows = item
    if not re.fullmatch(r"\d{4}_TEOS_XML_\d{2}[A-Z]+", batch_id):
        raise ValueError("Unsafe IRS batch name")
    url = IRS + f"{batch_id[:4]}/{batch_id}.zip"
    index = STORE / (batch_id + ".json")
    refs = read(index, {})
    if not offline:
        head = subprocess.check_output(["curl", "-fsSLI", "--proto", "=https", "--retry", "3",
                                        "--max-time", "35", url]).decode()
        size = int(re.findall(r"(?im)^content-length: (\d+)", head)[-1])
        tail = byte_range(url, "-9600000", 9_700_000)
        with directory(size, tail) as archive:
            members = {Path(it.filename).name: it for it in archive.infolist()}
            for row in rows:
                oid = row["OBJECT_ID"]
                member = members[oid + "_public.xml"]
                if refs.get(oid, {}).get("crc") == member.CRC and (STORE / refs[oid]["sha256"]).exists():
                    continue
                off = member.header_offset
                data = byte_range(url, f"{off}-{off+member.compress_size+1024}", member.compress_size + 4000)
                raw = unpack(member, data)
                decode(raw, row)
                atomic(STORE / digest(raw), raw)
                refs[oid] = dict(crc=member.CRC, sha256=digest(raw))
        save(index, refs)
    result = []
    for row in rows:
        sha = refs[row["OBJECT_ID"]]["sha256"]
        raw = (STORE / sha).read_bytes()
        if digest(raw) != sha:
            raise ValueError("IRS checksum mismatch")
        result.append(decode(raw, row))
    return result


def returns(offline=False):
    import duckdb
    batches, records, grants, indexes = {}, [], [], []
    with duckdb.connect(config={"threads": 2, "memory_limit": "512MB"}) as db:
        for year in range(2025, today().year + 1):
            url = IRS + f"{year}/index_{year}.csv"
            try:
                _, meta = fetch(url, max_bytes=200_000_000, offline=offline)
            except OSError as e:
                if year == today().year and year > 2026 and ("404" in str(e) or offline):
                    break
                raise
            path = str(CACHE / "objects" / meta["sha256"])
            rows = db.execute("""SELECT EIN, TAX_PERIOD, OBJECT_ID, XML_BATCH_ID, RETURN_TYPE
                FROM read_csv(?, all_varchar=true, header=true, strict_mode=false)
                WHERE EIN IN (SELECT unnest(?)) AND RETURN_TYPE IN ('990','990EZ','990PF')
                ORDER BY OBJECT_ID""", [path, list(FILERS)]).fetchall()
            columns = [c[0] for c in db.description]
            for values in rows:
                row = dict(zip(columns, values))
                if not re.fullmatch("[0-9]{18}", row["OBJECT_ID"]):
                    raise ValueError("Invalid IRS ID")
                batches.setdefault(row["XML_BATCH_ID"], []).append(row)
            indexes.append(meta)
    with ThreadPoolExecutor(3) as pool:
        for results in pool.map(lambda item: batch(item, offline), batches.items()):
            for obj, outgoing in results:
                records.append(obj)
                grants += outgoing
    if {r["ein"] for r in records} != FILERS.keys() or len(records) != len({r["objectId"] for r in records}):
        raise ValueError("IRS coverage or identity regression")
    save(STORE / "outgoing-review.json", grants)
    return dict(checkedAt=min(r["checkedAt"] for r in indexes), indexes=indexes,
                records=sorted(records, key=lambda r: (r["period"], r["objectId"]), reverse=True))


if __name__ == "__main__":
    save(DATA / "tax-returns.json", returns())

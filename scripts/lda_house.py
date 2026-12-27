"""Read all House filing versions before any subject or organization filters."""
from __future__ import annotations

import hashlib
import json
import re
import zipfile
from collections import Counter, defaultdict
from datetime import datetime
from xml.etree import ElementTree as ET

if __package__:
    from .build_network_evidence import key, xml_pages
    from .build_snapshot import CATEGORIES, clean_text, match_categories
    from .lda_calendar import ORDINALS
    from .lda_sources import CACHE, HOUSE, save
else:
    from build_network_evidence import key, xml_pages
    from build_snapshot import CATEGORIES, clean_text, match_categories
    from lda_calendar import ORDINALS
    from lda_sources import CACHE, HOUSE, save

# Preserve exact House member names separately from LDA.gov API identifiers.
CHAMBERS = {"U.S. HOUSE OF REPRESENTATIVES": "HOUSE OF REPRESENTATIVES", "U.S. SENATE": "SENATE"}
FORM = re.compile(r"^(?:Q([1-4])|([1-4])[AT@])Y?$")
# Dots in a longer initialism (the R.A.I.S.E. transportation program) are not word breaks here.
RELATED = re.compile(r"(?<![\w.])A\.[ \t]*I\b(?!\.[A-Za-z])\.?|\b(?:GenAI|deep[- ]?fakes?|NO FAKES Act|digital replicas?|"
                     r"automated decision[- ]?(?:making|systems?)|algorithmic (?:bias|discrimination)|"
                     r"(?:frontier|generative) models?)\b", re.I)


def archive_name(period):
    return period[:4] + "_" + ORDINALS[int(period[-1]) - 1] + "Quarter_XML.zip"


def parse(raw):
    try:
        return ET.fromstring(raw), False
    except ET.ParseError:
        # Some 2025 filings encode illegal XML controls in text fields.
        # Preserve the original ZIP and record the repair in the audit log.
        cleaned = re.sub(rb"&#(?:x0*(?:[0-8bcef]|1[0-9a-f])|0*(?:[0-8]|11|12|1[4-9]|2[0-9]|3[01]));",
                         b" ", raw, flags=re.I)
        return ET.fromstring(cleaned), True


def signed(doc):
    return datetime.strptime(clean_text(doc.findtext("signedDate")), "%m/%d/%Y %I:%M:%S %p")


def description(doc):
    return "\n".join(clean_text(d.text) for d in doc.findall("alis/ali_info/specific_issues/description"))


def form_quarter(code):
    m = FORM.fullmatch(code or "")
    return int(m[1] or m[2]) if m else None


def parties(doc):
    owner = doc.findtext("organizationName")
    if not clean_text(owner):
        owner = " ".join(clean_text(doc.findtext(k)) for k in ("firstName", "lastName"))
    return clean_text(owner), clean_text(doc.findtext("clientName"))


def read_quarter(period, checksum, cutoff):
    file = archive_name(period)
    # Keep the expensive parsing independent of the API or the previous release.
    rules = json.dumps([CATEGORIES, RELATED.pattern, CHAMBERS], sort_keys=True)
    revision = hashlib.sha256(rules.encode()).hexdigest()[:12]
    index_path = CACHE / "indexes" / (checksum + ".v4." + revision + ".json")
    if index_path.exists():
        result = json.loads(index_path.read_text())
        if result["asOf"] <= cutoff.isoformat() and not result["afterCutoff"]:
            return result
    rows, held, related, repairs, history = [], [], [], [], []
    groups = defaultdict(list)
    types = Counter()
    future = 0
    with zipfile.ZipFile(CACHE / file) as archive:
        for member in archive.namelist():
            doc, repaired = parse(archive.read(member))
            if repaired:
                repairs.append(member)
            stamp = signed(doc)
            if stamp.date() > cutoff:
                future += 1
                continue
            code = clean_text(doc.findtext("reportType"))
            types[code] += 1
            hid = clean_text(doc.findtext("houseID"))
            if not hid.isdigit() or form_quarter(code) != int(period[-1]) or doc.findtext("reportYear") != period[:4]:
                held.append({"period": period, "file": member, "reason": "Unrecognized report type, year or House ID"})
                continue
            reg, client = parties(doc)
            registrant_id = clean_text(doc.findtext("senateID")).split("-")[0]
            groups[hid].append((stamp, member, registrant_id, key(client), key(reg)))
        for hid, versions in sorted(groups.items()):
            versions.sort()
            stamp, member, *_ = versions[-1]
            for signed_at, name, registrant_id, client, reg in versions:
                history.append([hid, signed_at.isoformat(), name[:-4], registrant_id, client, reg])
            if len(versions) > 1 and stamp == versions[-2][0]:
                held.append({"period": period, "file": member, "reason": "Simultaneous reports for one House ID"})
                continue
            doc, _ = parse(archive.read(member))
            text = description(doc)
            if not match_categories(text):
                match = RELATED.search(text)
                if match and clean_text(doc.findtext("noLobbying")) != "Y":
                    reg, client = parties(doc)
                    start = max(text.rfind("\n", 0, match.start()) + 1, match.start() - 150)
                    end = min((text + "\n").find("\n", match.end()), match.end() + 200)
                    excerpt = ("…" if start and text[start - 1] != "\n" else "") + text[start:end]
                    if end < len(text) and text[end] != "\n":
                        excerpt += "…"
                    related.append(dict(houseDocument=member[:-4], houseId=hid, archive=HOUSE + file,
                                        term=match[0], periodId=period, client=client, registrant=reg,
                                        excerpt=excerpt, signedLocal=stamp.isoformat(),
                                        variant=bool(re.fullmatch(r"GenAI|A\.[ \t]*I\.?", match[0], re.I))))
                continue
            pages = list(xml_pages(doc))
            for activity in pages:
                activity["entities"] = [CHAMBERS.get(e, e) for e in activity["entities"] if e]
            if not pages or not any(match_categories(a["description"]) for a in pages) or clean_text(doc.findtext("noLobbying")) == "Y":
                held.append({"period": period, "file": member, "reason": "Unusable activity pages"})
                continue
            reg, client = parties(doc)
            rows.append(dict(house_id=hid, house_document=member[:-4],
                             senate_id_raw=clean_text(doc.findtext("senateID")),
                             signed=stamp.isoformat(), filing_type=clean_text(doc.findtext("reportType")),
                             client_name=client, registrant_name=reg,
                             expenses=clean_text(doc.findtext("expenses")) or None,
                             income=clean_text(doc.findtext("income")) or None,
                             expense_method=clean_text(doc.findtext("expensesMethod")) or None,
                             self_filed={"Y": True, "N": False}.get(clean_text(doc.findtext("selfSelect"))),
                             replaces=[name[:-4] for _, name, *_ in versions[:-1]],
                             termination_date=clean_text(doc.findtext("terminationDate")) or None,
                             activities=pages))
    result = dict(asOf=cutoff.isoformat(), afterCutoff=future, forms=dict(types), count=len(groups),
                  candidates=rows, held=held, related=related, xmlRepairs=repairs, history=history)
    save(index_path, result)
    return result


def registrations(year, cutoff):
    """Registration issues include anticipated work. Keep these out of activity rankings."""
    file = f"{year}_Registrations_XML.zip"
    records, held = [], []
    with zipfile.ZipFile(CACHE / file) as archive:
        for member in archive.namelist():
            doc, _ = parse(archive.read(member))
            when = signed(doc)
            if when.date() > cutoff:
                continue
            code = clean_text(doc.findtext("reportType"))
            if code not in {"RR", "RA"}:
                held.append({"file": member, "reason": "Unexpected registration form"})
                continue
            text = clean_text(doc.findtext("specific_issues"))
            if not match_categories(text):
                continue
            reg, client = parties(doc)
            records.append(dict(houseDocument=member[:-4], houseId=clean_text(doc.findtext("houseID")),
                                signedLocal=when.isoformat(), effectiveDate=clean_text(doc.findtext("effectiveDate")),
                                client=client, registrant=reg, formType=code, archive=HOUSE + file,
                                affiliates=[clean_text(a.text) for a in doc.findall("affiliatedOrgs/affiliatedOrg/affiliatedOrgName") if clean_text(a.text)],
                                foreignEntities=[clean_text(a.text) for a in doc.findall("foreignEntities/foreignEntity/name") if clean_text(a.text)],
                                specificIssues=text))
    return records, held

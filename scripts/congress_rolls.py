"""Reconcile both chamber indexes with BILLSTATUS recorded vote references."""
from __future__ import annotations

import html
import re
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

if __package__:
    from .congress_sources import as_of, slug_for, start_year
else:
    from congress_sources import as_of, slug_for, start_year


def house_page(src, congress, session, page, reuse):
    url = (f"https://clerk.house.gov/Votes/MemberVotes?CongressNum={congress}"
           f"&Session={'1st' if session == 1 else '2nd'}&Page={page}")
    raw = src.read(f"rolls/{congress}/{session}/House/{page}", url, "html", reuse=reuse).decode()
    count = re.search(r'of ([\d,]+) Results', raw)
    if not count:
        if "No Results" in raw or "No votes" in raw:
            return 0, []
        raise ValueError(f"Unexpected House index page {url}")
    rows = []
    for part in raw.split('class="role-call-vote"')[1:]:
        link = re.search(r'href="/Votes/(\d{4})(\d+)', part)
        if not link or int(link[1]) != start_year(congress) + session - 1:
            raise ValueError(f"Unexpected session on {url}")
        bill = re.search(rf'congress.gov/bill/{congress}/([A-Za-z]+)/(\d+)', part)
        day = re.search(r'\b[A-Za-z]{3} \d{1,2}, \d{4}', part)
        title = re.search(r'class="billdesc">(.*?)</span>', part, re.S)
        rows.append(dict(chamber="House", roll=str(int(link[2])),
                         date=datetime.strptime(day[0], "%b %d, %Y").date().isoformat() if day else None,
                         url=f"https://clerk.house.gov/evs/{link[1]}/roll{int(link[2]):03}.xml",
                         question=html.unescape(title[1].strip()) if title else "",
                         bill=slug_for(congress, bill[1].lower()+bill[2]) if bill else None))
    return int(count[1].replace(",", "")), rows


def chamber_rolls(src, congresses):
    records = []
    for congress in congresses:
        for session in (1, 2):
            year = start_year(congress) + session - 1
            if year > as_of().year:
                continue
            history = year < as_of().year and as_of().weekday() != 6
            menu = f"https://www.senate.gov/legislative/LIS/roll_call_lists/vote_menu_{congress}_{session}.xml"
            senate = ET.fromstring(src.read(f"rolls/{congress}/{session}/Senate", menu, "xml", reuse=history))
            if senate.findtext("congress") != str(congress) or senate.findtext("session") != str(session):
                raise ValueError(f"Unexpected Senate session {menu}")
            for vote in senate.findall("votes/vote"):
                roll = int(vote.findtext("vote_number"))
                citation = re.sub(r"[ .]", "", vote.findtext("issue") or "").lower()
                records.append(dict(chamber="Senate", roll=str(roll),
                                    date=datetime.strptime(f"{vote.findtext('vote_date')}-{year}", "%d-%b-%Y").date().isoformat(),
                                    url=f"https://www.senate.gov/legislative/LIS/roll_call_votes/vote{congress}{session}/vote_{congress}_{session}_{roll:05}.xml",
                                    question=vote.findtext("question") or "", bill=slug_for(congress,citation)))
            count, house = house_page(src, congress, session, 1, history)
            with ThreadPoolExecutor(max_workers=3) as pool:
                pages = range(2, (count+9)//10 + 1)
                for n, other in pool.map(lambda p: house_page(src, congress, session, p, history), pages):
                    if n != count:
                        raise ValueError("House index changed during pagination. Retry the collection.")
                    house.extend(other)
            if len({v["roll"] for v in house}) != count:
                raise ValueError("Incomplete House roll call inventory")
            records.extend(house)
    return records

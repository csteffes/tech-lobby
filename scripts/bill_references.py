"""Match specific LDA citations to the tracked Congress, retaining ambiguous references for review."""
from __future__ import annotations

import re
from datetime import date

if __package__:
    from .congress_sources import FIRST_CONGRESS, slug_for, start_year
else:
    from congress_sources import FIRST_CONGRESS, slug_for, start_year

# Filers use S 2750, S2750 and S-2750 as well as S. 2750. Avoid treating
# possessives, U.S. abbreviations and truncated numbers as Senate bills.
CITATION = re.compile(
    r"(?<![.'’])\b(H\.?\s*R\.?|S\.?|[HS]\.?\s*(?:(?:J|Con)\.?\s*)?Res\.?)"
    r"\s*(?:[-‐‑–—]\s*)?(\d{1,5})\b(?!\.\.\.|…|[.,/-]\d)", re.I,
)
# Distinguish observed title conflicts from another citation of the same
# number in the same filing (for example both S. 2750 titles in one LD-2).
OTHER_TITLE = {
    "s2750": "Precision Agriculture Loan Program|Dump Investments in Troublesome Communist Holdings|DITCH Act",
    "s2714": "CREATE AI|Creating Resources for Every American To Experiment",
    "s2381": "10 Percent Credit Card Interest Rate Cap",
    "hr6461": "National Climate Adaptation and Resilience",
    "hr5584": "Medicaid Third Party Liability",
    "s5238": "Ending Passenger Rail Forced Arbitration",
    "s3680": "Paid Family and Medical Leave Tax Credit Extension",
    "hr5360": "Closing the Racial Wealth Gap",
    "hr6371": "budget neutrality bill",
}


def named_congress(text, match):
    before = text[max(0, match.start() - 48):match.start()]
    after = text[match.end():match.end() + 48].lstrip(" ,:-(–—")
    named = (re.search(r"(\d{3})(?:st|nd|rd|th) congress[ :,(-]*$", before, re.I) or
             re.match(r"(\d{3})(?:st|nd|rd|th) congress\b", after, re.I))
    return int(named[1]) if named else None


def period_congress(period):
    if not re.fullmatch(r"\d{4}-q[1-4]", period or ""):
        return FIRST_CONGRESS
    return (int(period[:4]) - 1789) // 2 + 1


def conflicts(text: str, match: re.Match, slug: str) -> str | None:
    after = text[match.end():match.end() + 110].lstrip(" ,:-(–—")
    named = named_congress(text, match)
    congress = int(slug.split("-")[0]) if "-" in slug else FIRST_CONGRESS
    if named and named != congress:
        return "Different Congress named"
    after = re.sub(r"^(?:/\s*(?:S\.?|H\.?R\.?)\s*\d+[, -]*)?(?:the )?", "", after, flags=re.I)
    if slug in OTHER_TITLE and re.match(OTHER_TITLE[slug], after, re.I):
        return "Different title in the filing"
    year = re.match(r"[A-Za-z ’'–-]{2,78} Act of (20\d\d)\b", after)
    if year and int(year[1]) < start_year(congress):
        return "Earlier title year"
    return None


def date_conflict(bill: dict, posted: str | None, period: str | None) -> str | None:
    introduced = bill.get("introduced")
    if not introduced or not posted or not re.fullmatch(r"\d{4}-q[1-4]", period or ""):
        return "Date unavailable"
    try:
        introduction = date.fromisoformat(introduced)
        filing_date = date.fromisoformat(posted[:10])
    except ValueError:
        return "Date unavailable"
    if filing_date < introduction:
        return "Posted before introduction"
    quarter = f"{introduction.year}-q{(introduction.month + 2) // 3}"
    if period < quarter:
        return "Reporting period before introduction"
    return None


def review_refs(text: str, known: dict, posted: str | None, period: str | None, prior: dict | None = None) -> dict:
    # A saved full-text match may fall outside an abbreviated snapshot excerpt.
    decisions = dict(prior or {})
    confirmed = set()
    for match in CITATION.finditer(text or ""):
        kind = re.sub(r"[.\s]", "", match[1]).lower()
        citation = f"{kind}{int(match[2])}"
        congress = period_congress(period)
        named = named_congress(text, match)
        slug = slug_for(named or congress, citation)
        if slug not in known and named:
            slug = slug_for(congress, citation)
        # A Q4 filed in January still names the old Congress. A Q1 spanning
        # both terms needs a Congress qualifier or an unambiguous exact title.
        transition = (congress > FIRST_CONGRESS and period == f"{start_year(congress)}-q1" and not named)
        options = [slug, slug_for(congress - 1, citation)] if transition else [slug]
        matches = []
        for option in options:
            if option not in known:
                continue
            title = (known[option].get("title") or "").lower()
            tail = text[match.end():match.end() + len(title) + 12].lstrip(" ,:-(–—").lower()
            if title and tail.startswith(title) and not conflicts(text, match, option):
                matches.append(option)
        if len(matches) == 1:
            confirmed.add(matches[0])
            decisions[matches[0]] = None
            continue
        for option in options:
            if option in known and option not in confirmed:
                reason = conflicts(text, match, option)
                if transition:
                    reason = reason or "Reporting period spans two Congresses"
                decisions[option] = reason or decisions.get(option)
    return {slug: date_conflict(known[slug], posted, period) or reason
            for slug, reason in decisions.items() if slug in known}


def bill_refs(text: str, known: dict | set, posted: str | None = None, period: str | None = None) -> list[str]:
    # Nonprofit extracts also use the citation tokenizer without quarter metadata.
    if isinstance(known, set):
        result = {}
        for match in CITATION.finditer(text or ""):
            key = re.sub(r"[.\s]", "", match[1]).lower() + str(int(match[2]))
            number = named_congress(text, match)
            if not period and not number and any(slug.endswith("-" + key) for slug in known):
                continue
            slug = slug_for(number or period_congress(period), key)
            if slug in known and not conflicts(text, match, slug):
                result[slug] = None
        return list(result)
    return [slug for slug, reason in review_refs(text, known, posted, period).items() if not reason]

#!/usr/bin/env python3
"""Publish an audited, AI-matched LD-2 snapshot from the reconciled source cache.

All customers use the same selection rule. Count qualifying in-house expenses
when present, otherwise qualifying outside income. LD-1 and LD-203 histories
stay outside these aggregates. Missing amounts remain distinguishable from zero.
"""
from __future__ import annotations

import html
import json
import os
import re
from collections import Counter, defaultdict
from datetime import datetime
from decimal import Decimal
from pathlib import Path

if __package__:
    from .bill_references import bill_refs
    from .lda_calendar import calendar
    from .lda_history import check_registrations
    from .lda_sources import save, digest
else:
    from bill_references import bill_refs
    from lda_calendar import calendar
    from lda_history import check_registrations
    from lda_sources import save, digest

ROOT = Path(__file__).resolve().parents[1]
CACHE = Path(os.environ.get("LDA_CACHE", ROOT / ".cache" / "lda"))
RAW_PATH = CACHE / "filings.jsonl"
META_PATH = CACHE / "meta.json"
ENTITIES_PATH = ROOT / "data" / "entities.json"
DISPLAY_NAMES = json.loads((ROOT / "data" / "company-display-names.json").read_text())
OUT_PATH = ROOT / "data" / "snapshot.json"
BILLS_PATH = ROOT / "data" / "bills.json"

REGISTRY_TYPE = {"company": "tech-company", "venture": "venture", "trade-association": "tech-association", "nonprofit": "nonprofit"}

PERIODS = calendar()

CATEGORIES = [
    {
        "id": "ai",
        "name": "Artificial intelligence",
        "shortName": "AI",
        "summary": "Filings that discuss artificial intelligence, machine learning, generative models, or large language models.",
        "patterns": [
            r"artificial intelligence",
            r"machine learning",
            r"generative ai",
            r"large language models?",
            r"foundation models?",
            r"\bllms?\b",
            r"\bai\b",
        ],
    },
]

COMPILED = [
    (category["id"], [re.compile(pattern, re.I) for pattern in category["patterns"]])
    for category in CATEGORIES
]

# Known parent-company canonicalization rules: (regex against uppercased cleaned name, canonical display name, forced orgType)
CANONICAL_RULES: list[tuple[re.Pattern[str], str, str]] = [
    (re.compile(r"^META PLATFORMS\b"), "Meta Platforms", "tech-company"),
    (re.compile(r"^AMAZON(?:\.COM| WEB SERVICES| CORPORATE)?\b"), "Amazon", "tech-company"),
    (re.compile(r"^GOOGLE\b"), "Google", "tech-company"),
    (re.compile(r"^ALPHABET\b"), "Alphabet", "tech-company"),
    (re.compile(r"^APPLE\b"), "Apple", "tech-company"),
    (re.compile(r"^MICROSOFT\b"), "Microsoft", "tech-company"),
    (re.compile(r"^LINKEDIN\b"), "LinkedIn", "tech-company"),
    (re.compile(r"^ORACLE\b"), "Oracle", "tech-company"),
    (re.compile(r"^NVIDIA\b"), "NVIDIA", "tech-company"),
    (re.compile(r"^ANTHROPIC\b"), "Anthropic", "tech-company"),
    (re.compile(r"^OPENAI\b"), "OpenAI", "tech-company"),
    (re.compile(r"^OPEN AI\b"), "OpenAI", "tech-company"),
    (re.compile(r"^VERIZON\b"), "Verizon", "tech-company"),
    (re.compile(r"^AT&T\b"), "AT&T", "tech-company"),
    (re.compile(r"^T-MOBILE\b"), "T-Mobile", "tech-company"),
    (re.compile(r"^COMCAST\b"), "Comcast", "tech-company"),
    (re.compile(r"^CHARTER COMMUNICATIONS\b"), "Charter Communications", "tech-company"),
    (re.compile(r"^QUALCOMM\b"), "Qualcomm", "tech-company"),
    (re.compile(r"^DELL\b"), "Dell Technologies", "tech-company"),
    (re.compile(r"^SAMSUNG\b"), "Samsung Electronics", "tech-company"),
    (re.compile(r"^SALESFORCE\b"), "Salesforce", "tech-company"),
    (re.compile(r"^COINBASE\b"), "Coinbase", "tech-company"),
    (re.compile(r"^CISCO SYSTEMS\b"), "Cisco Systems", "tech-company"),
    (re.compile(r"^INTUIT\b"), "Intuit", "tech-company"),
    (re.compile(r"^UBER TECHNOLOGIES\b"), "Uber Technologies", "tech-company"),
    (re.compile(r"^NETFLIX\b"), "Netflix", "tech-company"),
    (re.compile(r"^HP INC\b"), "HP Inc.", "tech-company"),
    (re.compile(r"^HEWLETT PACKARD ENTERPRISE\b"), "Hewlett Packard Enterprise", "tech-company"),
    (re.compile(r"^INTEL CORP"), "Intel", "tech-company"),
    (re.compile(r"^INTERNATIONAL BUSINESS MACHINES\b|^IBM\b"), "IBM", "tech-company"),
    (re.compile(r"^ADVANCED MICRO DEVICES\b|^AMD\b"), "AMD", "tech-company"),
    (re.compile(r"^WAYMO\b"), "Waymo", "tech-company"),
    (re.compile(r"^TAIWAN SEMICONDUCTOR\b|^TSMC\b"), "TSMC", "tech-company"),
    (re.compile(r"^APPLIED MATERIALS\b"), "Applied Materials", "tech-company"),
    (re.compile(r"^PALO ALTO NETWORKS\b"), "Palo Alto Networks", "tech-company"),
    (re.compile(r"^DOORDASH\b"), "DoorDash", "tech-company"),
    (re.compile(r"^EBAY\b"), "eBay", "tech-company"),
    (re.compile(r"^PAYPAL\b"), "PayPal", "tech-company"),
    (re.compile(r"^TESLA\b"), "Tesla", "tech-company"),
    (re.compile(r"^MOTOROLA SOLUTIONS\b"), "Motorola Solutions", "tech-company"),
    (re.compile(r"^ADOBE\b"), "Adobe", "tech-company"),
    (re.compile(r"^BLOCK\b(?!CHAIN)"), "Block", "tech-company"),
    (re.compile(r"^PAYWARD\b|^KRAKEN\b"), "Kraken (Payward)", "tech-company"),
    (re.compile(r"^SPOTIFY\b"), "Spotify", "tech-company"),
    (re.compile(r"^MICRON TECHNOLOGY\b"), "Micron Technology", "tech-company"),
    (re.compile(r"^BROADCOM\b"), "Broadcom", "tech-company"),
    (re.compile(r"^EQUINIX\b"), "Equinix", "tech-company"),
    (re.compile(r"^ERICSSON\b"), "Ericsson", "tech-company"),
    (re.compile(r"^SCALE AI\b"), "Scale AI", "tech-company"),
    (re.compile(r"^TEXAS INSTRUMENTS\b"), "Texas Instruments", "tech-company"),
    (re.compile(r"^RIPPLE\b"), "Ripple", "tech-company"),
    (re.compile(r"^SAP AMERICA\b|^SAP SE\b"), "SAP", "tech-company"),
    (re.compile(r"^SYNOPSYS\b"), "Synopsys", "tech-company"),
    (re.compile(r"^WORKDAY\b"), "Workday", "tech-company"),
    (re.compile(r"^CROWDSTRIKE\b"), "CrowdStrike", "tech-company"),
    (re.compile(r"^STRIPE\b"), "Stripe", "tech-company"),
    (re.compile(r"^TRELLIX\b"), "Trellix", "tech-company"),
    (re.compile(r"^CIRCLE\b(?! K)"), "Circle", "tech-company"),
    (re.compile(r"^SHOPIFY\b"), "Shopify", "tech-company"),
    (re.compile(r"^PALANTIR\b"), "Palantir Technologies", "tech-company"),
    (re.compile(r"^NOKIA\b"), "Nokia", "tech-company"),
    (re.compile(r"^SERVICENOW\b"), "ServiceNow", "tech-company"),
    (re.compile(r"^DUCK\s*DUCK\s*GO(?:,?\s+INC\.?)?$"), "DuckDuckGo", "tech-company"),
    # The Joseph Group files under X, Inc. F/K/A Twitter. Do not match unrelated X, Inc. clients.
    (re.compile(r"^X CORP\b|^X,?\s+INC\.?\s+\(?(?:F/?K/?A|FORMERLY)\s+TWITTER\b"), "X Corp.", "tech-company"),
    (re.compile(r"^SPACE EXPLORATION TECHNOLOGIES\b|^SPACEX\b"), "SpaceX", "tech-company"),
    (re.compile(r"^LUMEN TECHNOLOGIES\b"), "Lumen Technologies", "tech-company"),
    (re.compile(r"^DISH NETWORK\b|^ECHOSTAR\b"), "EchoStar / Dish Network", "tech-company"),
    (re.compile(r"^AMERICAN TOWER\b"), "American Tower", "tech-company"),
    (re.compile(r"^COX ENTERPRISES\b|^COX COMMUNICATIONS\b"), "Cox Communications", "tech-company"),
    (re.compile(r"^ASML\b"), "ASML", "tech-company"),
    (re.compile(r"^GLOBALFOUNDRIES\b"), "GlobalFoundries", "tech-company"),
    (re.compile(r"^LENOVO\b"), "Lenovo", "tech-company"),
    (re.compile(r"^LG ELECTRONICS\b"), "LG Electronics", "tech-company"),
    (re.compile(r"^SAS INSTITUTE\b"), "SAS Institute", "tech-company"),
    (re.compile(r"^COGNIZANT\b"), "Cognizant", "tech-company"),
    (re.compile(r"^BOOKING HOLDINGS\b"), "Booking Holdings", "tech-company"),
    (re.compile(r"^SONY INTERACTIVE\b"), "Sony Interactive Entertainment", "tech-company"),
    (re.compile(r"^VIASAT\b"), "Viasat", "tech-company"),
    (re.compile(r"^TP-LINK\b"), "TP-Link", "tech-company"),
    (re.compile(r"^DROPBOX\b"), "Dropbox", "tech-company"),
    (re.compile(r"^BITDEER\b"), "Bitdeer Technologies", "tech-company"),
    (re.compile(r"^TWILIO\b"), "Twilio", "tech-company"),
    (re.compile(r"^KLA CORP"), "KLA Corporation", "tech-company"),
    (re.compile(r"^ROKU\b"), "Roku", "tech-company"),
    (re.compile(r"^AUTODESK\b"), "Autodesk", "tech-company"),
    (re.compile(r"^KYNDRYL\b"), "Kyndryl", "tech-company"),
    (re.compile(r"^TENABLE\b"), "Tenable", "tech-company"),
    (re.compile(r"^SKYWATER TECHNOLOGY\b"), "SkyWater Technology", "tech-company"),
    (re.compile(r"^PERATON\b"), "Peraton", "tech-company"),
    (re.compile(r"^CIENA\b"), "Ciena", "tech-company"),
    (re.compile(r"^BOSTON DYNAMICS\b"), "Boston Dynamics", "tech-company"),
    (re.compile(r"^TERADYNE\b"), "Teradyne", "tech-company"),
    (re.compile(r"^JUMP CRYPTO\b"), "Jump Crypto", "tech-company"),
    (re.compile(r"^PINTEREST\b"), "Pinterest", "tech-company"),
    (re.compile(r"^C3\.AI\b"), "C3.ai", "tech-company"),
    (re.compile(r"^RIOT PLATFORMS\b"), "Riot Platforms", "tech-company"),
    (re.compile(r"^ARM INC\b|^ARM LIMITED\b"), "Arm", "tech-company"),
    (re.compile(r"^BINANCE\b"), "Binance", "tech-company"),
    (re.compile(r"^KUCOIN\b"), "KuCoin", "tech-company"),
    (re.compile(r"^AURORA INNOVATION\b|^AURORA OPERATIONS\b"), "Aurora Innovation", "tech-company"),
    (re.compile(r"^ZOOX\b"), "Zoox", "tech-company"),
    (re.compile(r"^COREWEAVE\b"), "CoreWeave", "tech-company"),
    (re.compile(r"^DATABRICKS\b"), "Databricks", "tech-company"),
    (re.compile(r"^SNOWFLAKE\b"), "Snowflake", "tech-company"),
    (re.compile(r"^CLOUDFLARE\b"), "Cloudflare", "tech-company"),
    (re.compile(r"^FORTINET\b"), "Fortinet", "tech-company"),
    (re.compile(r"^ZSCALER\b"), "Zscaler", "tech-company"),
    (re.compile(r"^OKTA\b"), "Okta", "tech-company"),
    (re.compile(r"^MARVELL\b"), "Marvell Technology", "tech-company"),
    (re.compile(r"^NXP\b"), "NXP Semiconductors", "tech-company"),
    (re.compile(r"^ZOOM COMMUNICATIONS\b|^ZOOM VIDEO\b"), "Zoom", "tech-company"),
    (re.compile(r"^ROBLOX\b"), "Roblox", "tech-company"),
    (re.compile(r"^SNAP INC\b"), "Snap", "tech-company"),
    (re.compile(r"^REDDIT\b"), "Reddit", "tech-company"),
    (re.compile(r"^LYFT\b"), "Lyft", "tech-company"),
    (re.compile(r"^CONSENSYS\b"), "Consensys", "tech-company"),
    (re.compile(r"^COHERE\b"), "Cohere", "tech-company"),
    (re.compile(r"^FIGMA\b"), "Figma", "tech-company"),
    (re.compile(r"^DISCORD\b"), "Discord", "tech-company"),
    (re.compile(r"^INTERDIGITAL\b"), "InterDigital", "tech-company"),
    (re.compile(r"^SK AMERICAS\b|^SK HYNIX\b"), "SK Americas / SK hynix", "tech-company"),
    (re.compile(r"^CORNING\b"), "Corning", "tech-company"),
    (re.compile(r"^ANDURIL\b"), "Anduril Industries", "tech-company"),
    (re.compile(r"^BYTEDANCE\b|^TIKTOK\b"), "TikTok / ByteDance", "tech-company"),
    (re.compile(r"^ROBINHOOD\b"), "Robinhood", "tech-company"),
    (re.compile(r"^AIRBNB\b"), "Airbnb", "tech-company"),
    (re.compile(r"^SHIFT5\b"), "Shift5", "tech-company"),
    (re.compile(r"^VANNEVAR LABS\b"), "Vannevar Labs", "tech-company"),
    (re.compile(r"^CORETSU\b"), "Coretsu", "tech-company"),
    (re.compile(r"^GEMINI SPACE STATION\b|^GEMINI TRUST\b"), "Gemini", "tech-company"),
    (re.compile(r"^ACCENTURE\b"), "Accenture", "tech-company"),
    (re.compile(r"^LEIDOS\b"), "Leidos", "tech-company"),
    (re.compile(r"^BOOZ ALLEN HAMILTON\b"), "Booz Allen Hamilton", "tech-company"),
    (re.compile(r"^SCIENCE APPLICATIONS INTERNATIONAL\b|^SAIC\b"), "SAIC", "tech-company"),
    # Tech trade groups & coalitions
    (re.compile(r"^CTIA\b"), "CTIA - The Wireless Association", "tech-association"),
    (re.compile(r"^NCTA\b|^NATIONAL CABLE AND TELECOMMUNICATIONS\b"), "NCTA - The Internet & Television Association", "tech-association"),
    (re.compile(r"^SOFTWARE & INFORMATION INDUSTRY ASSOCIATION\b"), "Software & Information Industry Association (SIIA)", "tech-association"),
    (re.compile(r"^ENTERTAINMENT SOFTWARE ASSOCIATION\b"), "Entertainment Software Association", "tech-association"),
    (re.compile(r"^INFORMATION TECHNOLOGY INDUSTRY COUNCIL\b"), "Information Technology Industry Council (ITI)", "tech-association"),
    (re.compile(r"^UNITED STATES TELECOM\b|^USTELECOM\b"), "USTelecom", "tech-association"),
    (re.compile(r"^BUSINESS SOFTWARE ALLIANCE\b"), "BSA | The Software Alliance", "tech-association"),
    (re.compile(r"^TECHNOLOGY NETWORK\b|^TECHNET\b"), "TechNet", "tech-association"),
    (re.compile(r"^SEMICONDUCTOR INDUSTRY ASSOCIATION\b"), "Semiconductor Industry Association (SIA)", "tech-association"),
    (re.compile(r"^SEMI$"), "SEMI", "tech-association"),
    (re.compile(r"^BLOCKCHAIN ASSOCIATION\b"), "Blockchain Association", "tech-association"),
    (re.compile(r"^CRYPTO COUNCIL FOR INNOVATION\b"), "Crypto Council for Innovation", "tech-association"),
    (re.compile(r"^THE DIGITAL CHAMBER\b|^CHAMBER OF DIGITAL COMMERCE\b"), "The Digital Chamber", "tech-association"),
    (re.compile(r"^AUTONOMOUS VEHICLE INDUSTRY ASSOCIATION\b"), "Autonomous Vehicle Industry Association", "tech-association"),
    (re.compile(r"^AMERICANS FOR RESPONSIBLE INNOVATION\b"), "Americans for Responsible Innovation", "nonprofit"),
    (re.compile(r"^AI POLICY NETWORK ACTION$"), "AI Policy Network Action", "tech-association"),
    (re.compile(r"^COMPETITIVE CARRIERS ASSOCIATION\b"), "Competitive Carriers Association", "tech-association"),
    (re.compile(r"^NATIONAL TELECOMMUNICATIONS COOPERATIVE\b|^NTCA\b"), "NTCA - The Rural Broadband Association", "tech-association"),
    (re.compile(r"^NATIONAL VENTURE CAPITAL ASSOCIATION\b"), "National Venture Capital Association (NVCA)", "tech-association"),
    (re.compile(r"^NETCHOICE\b"), "NetChoice", "tech-association"),
    (re.compile(r"^COMPUTER & COMMUNICATIONS INDUSTRY\b|^CCIA\b"), "Computer & Communications Industry Association (CCIA)", "tech-association"),
    (re.compile(r"^CONSUMER TECHNOLOGY ASSOCIATION\b"), "Consumer Technology Association (CTA)", "tech-association"),
    (re.compile(r"^DEFI EDUCATION FUND\b"), "DeFi Education Fund", "tech-association"),
    (re.compile(r"^COIN CENTER\b"), "Coin Center", "tech-association"),
    # An AI research mission or technology in a name doesn't imply a commercial filer.
    (re.compile(r"^MODEL EVALUATION AND THREAT RESEARCH\b"), "Model Evaluation and Threat Research, Inc. (METR)", "nonprofit"),
    (re.compile(r"^PALISADE RESEARCH\b"), "Palisade Research", "nonprofit"),
    (re.compile(r"^RESPONSIBLE INNOVATION LABS\b"), "Responsible Innovation Labs", "nonprofit"),
    (re.compile(r"^INTERNET2\b"), "Internet2", "nonprofit"),
    (re.compile(r"^COMMUNICATIONS WORKERS OF AMERICA(?: \(CWA\))?$"), "Communications Workers of America", "other"),
    (re.compile(r"^THE FINTECH ACCORD$"), "The Fintech Accord", "other"),
    (re.compile(r"^THE MCENTEE GROUP(?:,? L\.?L\.?C\.?)?$"), "The McEntee Group", "other"),
    (re.compile(r"^AI SALON$"), "AI Salon", "other"),
    # Notable non-tech organizations to guarantee they are never misclassified as tech companies
    (re.compile(r"^RTX\b|^RAYTHEON\b"), "RTX (Raytheon)", "other"),
    (re.compile(r"^LOCKHEED MARTIN\b"), "Lockheed Martin", "other"),
    (re.compile(r"^NORTHROP GRUMMAN\b"), "Northrop Grumman", "other"),
    (re.compile(r"^GENERAL DYNAMICS\b"), "General Dynamics", "other"),
    (re.compile(r"^BOEING\b"), "Boeing", "other"),
    (re.compile(r"^L3HARRIS\b"), "L3Harris Technologies", "other"),
    (re.compile(r"^NOOSHEEN HASHEMI\b"), "Noosheen Hashemi", "other"),
    (re.compile(r"^STATE OF LOC NATION\b"), "State of Loc Nation Global Public Benefit Corp.", "other"),
    (re.compile(r"^CHAMBER OF COMMERCE OF THE U\.S\.A\.|^U\.S\. CHAMBER OF COMMERCE"), "U.S. Chamber of Commerce", "other"),
    (re.compile(r"^NATIONAL ASSOCIATION OF REALTORS\b"), "National Association of Realtors", "other"),
    (re.compile(r"^THE BUSINESS ROUNDTABLE\b|^BUSINESS ROUNDTABLE\b"), "Business Roundtable", "other"),
    (re.compile(r"^PHARMACEUTICAL RESEARCH AND MANUFACTURERS\b"), "PhRMA", "other"),
]

ASSOC_NAME_RE = re.compile(
    r"\b(ASSOCIATION|ASSN|COUNCIL|ALLIANCE|COALITION|FEDERATION|CHAMBER|INSTITUTE|FOUNDATION|NETWORK|UNION|SOCIETY|CONFERENCE|FORUM|INITIATIVE|PROJECT|ADVOCACY|ACTION FUND|CONSORTIUM|GUILD|LEAGUE|ROUNDTABLE|COMMITTEE|CENTER FOR|PARTNERSHIP)\b",
    re.I,
)
ASSOC_DESC_RE = re.compile(
    r"\b(trade association|industry association|non[- ]?profit|501\s*\(c\)|advocacy|labor union|member association|coalition|think tank|trade group)\b",
    re.I,
)
NON_TECH_RE = re.compile(
    r"\b(UNIVERSITY|COLLEGE|SCHOOL OF|HOSPITAL|HEALTH SYSTEM|HEALTH CARE|HEALTHCARE|MEDICAL CENTER|PHARMA|BIOTECH|THERAPEUTICS|INSURANCE|BANK\b|BANKING|BANCORP|CREDIT UNION|REAL ESTATE|REALTOR|MORTGAGE|ENERGY|ELECTRIC|UTILITY|POWER CO|PETROLEUM|OIL\b|GAS\b|MINING|AIRLINE|RAILROAD|FREIGHT|SHIPPING|POSTAL|FARM|AGRICULTUR|SOYBEAN|CATTLE|FOOD|BEVERAGE|RESTAURANT|HOTEL|LODGING|RETAIL|GROCERY|SUPERMARKET|AUTOMOTIVE MANUFACTURING|AUTOMOBILE|PUBLISHING|NEWSPAPER|BROADCASTERS|RECORDING INDUSTRY|MOTION PICTURE|CITY OF|COUNTY OF|STATE OF|TRIBE|TRIBAL|TOWN OF|PORT OF|TRANSIT AUTHORITY|SOVEREIGN GOV)\b",
    re.I,
)
TECH_DESC_RE = re.compile(
    r"\b(artificial intelligence|\bai\b|machine learning|semiconductor|microelectronics|chipmaker|chip design|foundry|cloud computing|cloud infrastructure|cloud communications|data center|data centre|hyperscale|cybersecurity|cyber security|information security|software|saas|technology company|tech company|computer technology|computer hardware|electronics manufacturer|telecommunications|wireless network|wireless carrier|broadband|fiber network|satellite internet|cryptocurrency|crypto|digital asset|blockchain|stablecoin|bitcoin|autonomous vehicle|self[- ]driving|robotaxi|robotics|quantum computing|internet search|social media|streaming platform|online storage|online marketplace|fintech|financial technology|defense technology|enterprise software|data analytics|developer platform|wi-fi|networking|edtech)\b",
    re.I,
)
TECH_NAME_RE = re.compile(
    r"\b(TECHNOLOGIES|TECH\b|SOFTWARE|SYSTEMS|SEMICONDUCTOR|MICROELECTRONICS|CYBER|CLOUD|ROBOTICS|AI\b|\.AI\b|CRYPTO|BLOCKCHAIN|LABS\b|DATA CENTERS?|TELECOM|WIRELESS|BROADBAND|FIBER|DIGITAL ASSETS?)\b",
    re.I,
)


def money(value: object) -> float | None:
    if value is None or value == "":
        return None
    return float(value)


def clean_text(raw: str | None) -> str:
    if not raw:
        return ""
    text = html.unescape(raw)
    text = text.replace("\u200b", "").replace("â€‹", "")
    return re.sub(r"\s+", " ", text).strip()


def normalize_raw_name(raw_name: str) -> str:
    name = clean_text(raw_name)
    # Handle "Lobbying Firm ON BEHALF OF Real Client" / "OBO"
    obo = re.search(r"\b(?:ON BEHALF OF|OBO)\s+(.+)$", name, re.I)
    if obo:
        name = obo.group(1).strip()
    return name


def title_case_org(name: str) -> str:
    if not name.isupper():
        return name
    small = {"of", "and", "the", "for", "in", "on", "at", "to", "a", "an", "by"}
    acronyms = {"USA", "US", "U.S.", "U.S.A.", "LLC", "LLP", "LP", "INC", "CORP", "PBC", "AI", "IT", "TV", "IP", "5G", "CEO", "EV", "NA"}
    words = name.split()
    out = []
    for idx, word in enumerate(words):
        stripped = word.strip(".,()\"'")
        if stripped in acronyms or (word.lower() not in small and len(stripped) <= 3 and stripped.isalpha() and stripped not in {"THE", "AND", "FOR", "INC", "LTD"}):
            out.append(word)
        elif idx > 0 and word.lower() in small:
            out.append(word.lower())
        else:
            out.append(word.capitalize())
    return " ".join(out)


# Match the filed names exactly. The broad discovery searches for these two
# entities also find AI Policy Network Action and the Center for AI Safety.
REVIEWED_CLIENTS = {
    alias: profile
    for profile in json.loads((ROOT / "lib" / "reviewed-clients.json").read_text())
    for alias in profile["aliases"]
}
REGISTRY = [
    (re.compile(item["match"], re.I), item.get("profileSlug", item["slug"]), item["name"], REGISTRY_TYPE.get(item["type"], "other"))
    for item in (json.loads(ENTITIES_PATH.read_text()) if ENTITIES_PATH.exists() else [])
    if item.get("match") and item["slug"] not in {"ai-policy-network", "cais"}
]


# Preserve public profile URLs even when the entity registry uses a shorter ID.
PUBLIC_SLUGS = {
    "iti": "information-technology-industry-council-iti",
    "ccia": "computer-communications-industry-association-ccia",
    "us-chamber": "u-s-chamber-of-commerce",
    "nvca": "national-venture-capital-association-nvca",
    "palantir": "palantir-technologies",
    "encode": "encode-ai",
    "fli": "future-of-life-institute",
    "cais": "center-for-ai-safety-action-fund",
    "control-ai": "control-ai-us",
}


def canonicalize_company(raw_name: str) -> tuple[str, str, str | None]:
    """Return (canonical_key, display_name, forced_org_type)."""
    reviewed = REVIEWED_CLIENTS.get(clean_text(raw_name).upper())
    if reviewed:
        return reviewed["slug"], reviewed["name"], reviewed["orgType"]
    cleaned = normalize_raw_name(raw_name)
    upper = cleaned.upper()

    if re.search(r"\bASCAP\b|AMERICAN SOCIETY OF COMPOSERS,? AUTHORS", upper):
        return ("american-society-of-composers-authors-and-publishers-ascap", "American Society of Composers, Authors and Publishers (ASCAP)", "other")

    for pattern, slug, name, kind in REGISTRY:
        if pattern.search(cleaned):
            return (PUBLIC_SLUGS.get(slug, slug), name, kind)

    for pattern, canonical_name, forced_type in CANONICAL_RULES:
        if pattern.search(upper):
            return (slugify(canonical_name), canonical_name, forced_type)

    # Strip parenthetical FKA/formerly notes and trailing legal/affiliate boilerplate for grouping
    base = re.sub(r"\s*\((?:FORMERLY|F/?K/?A|D/?B/?A|A/?K/?A)[^)]*\)", "", upper, flags=re.I)
    base = re.sub(r"\s+(?:AND|&)\s+(?:VARIOUS\s+)?(?:SUBSIDIARIES|AFFILIATES)\b.*$", "", base)
    base = re.sub(r",?\s*\b(?:INCORPORATED|CORPORATION|COMPANY|LIMITED|HOLDINGS?|GROUP|USA|U\.S\.A?\.|INC|CORP|CO|LLC|L\.L\.C\.|LLP|LP|L\.P\.|LTD|PBC|PLC|N\.A\.)\.?$", "", base)
    base = re.sub(r",?\s*\b(?:INC|CORP|LLC|LLP|LP|LTD|PBC|PLC)\.?$", "", base)
    base = re.sub(r"[^A-Z0-9&.+ ]+", " ", base)
    base = re.sub(r"\s+", " ", base).strip()
    if not base:
        base = upper or "UNKNOWN CLIENT"

    display = title_case_org(base)
    return (slugify(base), display, None)


def slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return slug or "organization"


def classify_org(
    display_name: str,
    forced_type: str | None,
    descriptions: list[str],
    issue_codes: Counter[str],
) -> str:
    if forced_type:
        return forced_type

    combined_desc = " ".join(descriptions)
    name_and_desc = f"{display_name} {combined_desc}"

    is_assoc = bool(ASSOC_NAME_RE.search(display_name) or ASSOC_DESC_RE.search(combined_desc))
    is_non_tech = bool(NON_TECH_RE.search(name_and_desc))
    is_tech_desc = bool(TECH_DESC_RE.search(combined_desc))
    is_tech_name = bool(TECH_NAME_RE.search(display_name))

    total_codes = sum(issue_codes.values()) or 1
    tech_code_share = (issue_codes.get("CPI", 0) + issue_codes.get("TEC", 0) + issue_codes.get("SCI", 0)) / total_codes

    if is_assoc:
        if (is_tech_desc or is_tech_name or tech_code_share >= 0.45) and not is_non_tech:
            return "tech-association"
        return "other"

    if is_non_tech:
        return "other"

    if is_tech_desc:
        return "tech-company"

    if is_tech_name and tech_code_share >= 0.25:
        return "tech-company"

    return "other"


def filing_text(filing: dict) -> str:
    """Specific-issue text only. The client's general description is not a lobbying issue."""
    parts = []
    for activity in filing.get("activities") or []:
        parts.append(clean_text(activity.get("description")))
    return "\n".join(parts)


def read_jsonl(path: Path) -> list[dict]:
    if not path.exists():
        return []
    with path.open(encoding="utf-8") as handle:
        return [json.loads(line) for line in handle if line.strip()]


def collapse_amendments(filings: list[dict]) -> list[dict]:
    """Apply the latest LD-2 before screening. Never collapse two unknown identities."""
    latest = {}
    for f in filings:
        if not re.fullmatch(r"(?:Q[1-4]|[1-4][TA@])Y?", f.get("filing_type") or ""):
            continue
        reg, client = f.get("registrant_id"), f.get("client_id")
        if reg and client:
            identity = ("lda", reg, client)
        elif f.get("house_id"):
            identity = ("house", f["house_id"])
        else:
            raise ValueError("Cannot resolve the LD-2 filing family")
        key = (*identity, f["filing_year"], f["filing_period"])
        posted = datetime.fromisoformat(f["dt_posted"].replace("Z", "+00:00"))
        if key in latest:
            before, prior = latest[key]
            if posted == before and f["filing_uuid"] != prior["filing_uuid"]:
                raise ValueError("Conflicting LD-2 filings at the same timestamp")
            if posted <= before:
                continue
        latest[key] = posted, f
    return [f for _, f in latest.values()]


def match_categories(text: str) -> list[str]:
    hits = []
    for category_id, patterns in COMPILED:
        if any(pattern.search(text) for pattern in patterns):
            hits.append(category_id)
    return hits


def excerpt_for(filing: dict, categories: list[str]) -> str:
    patterns = []
    for category_id, compiled in COMPILED:
        if category_id in categories:
            patterns.extend(compiled)
    descriptions = [
        clean_text(activity.get("description"))
        for activity in filing.get("activities") or []
        if clean_text(activity.get("description"))
    ]
    chosen = ""
    for description in descriptions:
        if any(pattern.search(description) for pattern in patterns):
            chosen = description
            break
    if not chosen and descriptions:
        chosen = descriptions[0]
    if len(chosen) > 260:
        match = next((m for rx in patterns if (m := rx.search(chosen))), None)
        start = max(0, min((match.start() if match else 0) - 90, len(chosen) - 254))
        return ("…" if start else "") + chosen[start:start + 254].strip() + ("…" if start + 254 < len(chosen) else "")
    return chosen


def period_id(year: int, period: str) -> str | None:
    for item_id, item_year, item_period, _label in PERIODS:
        if item_year == year and item_period == period:
            return item_id
    return None


def annotate(filing: dict, known_bills: dict) -> dict:
    income = money(filing.get("income"))
    expenses = money(filing.get("expenses"))
    amount, kind = (expenses, "expenses") if expenses is not None else ((income, "income") if income is not None else (None, None))
    entities = set()
    ai_entities = set()
    lobbyists = {}
    text = []
    for activity in filing.get("activities") or []:
        for ent in activity.get("entities") or []:
            if clean_text(ent):
                entities.add(clean_text(ent))
                if match_categories(clean_text(activity.get("description"))):
                    ai_entities.add(clean_text(ent))
        for person in activity.get("lobbyists") or []:
            if person.get("name"):
                lobbyists[person["name"]] = person
        text.append(clean_text(activity.get("description")))
    raw_name = filing.get("client_name") or ""
    slug, display, forced = canonicalize_company(raw_name)
    # Only migrate the reviewed pair of profiles. Keep unrelated House-ID
    # assignments even if their client text now resembles a reviewed alias.
    reviewed = REVIEWED_CLIENTS.get(clean_text(raw_name).upper())
    previous = filing.get("previous_slug")
    if previous and (not reviewed or previous not in (reviewed["old"], reviewed["slug"])):
        slug, display = filing["previous_slug"], filing["previous_name"]
        forced = filing["previous_type"]
    return {
        **filing,
        "period_id": period_id(int(filing["filing_year"]), filing["filing_period"]),
        "categories": match_categories(filing_text(filing)),
        "amount": amount,
        "amount_kind": kind,
        "company_slug": slug,
        # Keep classification and matching independent of editorial spelling changes.
        "classification_name": display,
        "company_display": DISPLAY_NAMES.get(slug, display),
        "forced_type": forced,
        "lobbied_house": "HOUSE OF REPRESENTATIVES" in entities,
        "lobbied_senate": "SENATE" in entities,
        "ai_contact_house": "HOUSE OF REPRESENTATIVES" in ai_entities,
        "ai_contact_senate": "SENATE" in ai_entities,
        "agencies": sorted(entities - {"HOUSE OF REPRESENTATIVES", "SENATE"}),
        "lobbyists": list(lobbyists.values()),
        "bills": bill_refs(" ".join(text), known_bills, filing.get("dt_posted"),
                           period_id(int(filing["filing_year"]), filing["filing_period"])),
    }


def quarter_total(rows: list[dict]) -> tuple[float, str, int]:
    """All-issue quarterly total: in-house expenses when the organization filed them, else firm income."""
    expense_rows = [r for r in rows if r["amount_kind"] == "expenses"]
    if expense_rows:
        return float(sum(Decimal(str(r["amount"])) for r in expense_rows)), "expenses", len(expense_rows)
    income_rows = [r for r in rows if r["amount_kind"] == "income"]
    return float(sum(Decimal(str(r["amount"])) for r in income_rows)), "income", len(income_rows)


def pct(now: float, before: float) -> float | None:
    return round(((now - before) / before) * 100, 1) if before > 0 else None


def retired_profiles(snapshot, retired, prior):
    """Keep former company and firm links resolvable without counting withdrawn rows."""
    def firm(row):
        label = re.sub(r"[^a-z0-9]+", "-", row["registrantName"].lower().replace("&", " and ")).strip("-")
        client = re.sub(r"[^a-z0-9]", "", row["clientName"].lower().replace("&", " and "))
        outside = row.get("selfFiled") is False or (row.get("selfFiled") is None and row.get("amountKind") != "expenses")
        return label if outside and label.replace("-", "") != client else None

    active = {"companies": {r["companySlug"] for r in snapshot["filings"]},
              "firms": {firm(r) for r in snapshot["filings"]}}
    index = {section: {p["slug"]: p for p in prior.get(section, []) if p["slug"] not in slugs}
             for section, slugs in active.items()}
    for row in retired:
        reason = row.get("reason") or "The latest report no longer qualifies for the AI activity dataset."
        receipt = {k: row.get(k) for k in ("uuid", "documentUrl", "periodId", "formType", "houseDocument",
                                         "archive", "clientName", "registrantName")}
        receipt["reason"] = reason
        for section, slug, name, kind in [
            ("companies", row["companySlug"], row["companyName"], row["orgType"]),
            ("firms", firm(row), row["registrantName"], "firm"),
        ]:
            if not slug or slug in active[section]:
                continue
            profile = index[section].setdefault(slug, dict(slug=slug, name=name, orgType=kind, reason=reason, records=[]))
            if not any(r["uuid"] == row["uuid"] for r in profile["records"]):
                profile["records"].append(receipt)
            if profile["reason"] != reason:
                profile["reason"] = "No current AI activity report remains for this profile."
    return {k: [rows[slug] for slug in sorted(rows)] for k, rows in index.items()}


def main() -> None:
    if not RAW_PATH.exists():
        raise SystemExit(f"missing raw filings at {RAW_PATH}; run scripts/ingest_lda.py")

    known_bills = {b["slug"]: b for b in json.loads(BILLS_PATH.read_text())["bills"]} if BILLS_PATH.exists() else {}
    meta = json.loads(META_PATH.read_text())
    if meta["sha256"] != digest(RAW_PATH.read_bytes()):
        raise ValueError("Source cache and LDA release manifest disagree")
    coverage = meta["coverage"]
    if coverage["status"] != "reconciled" or coverage["throughPeriod"] != PERIODS[-1][0]:
        raise ValueError("Incomplete or mismatched LDA period")
    reg_path = OUT_PATH.with_name("lda-registrations.json")
    registrations = json.loads((CACHE / "registrations.json").read_text())
    if len(registrations["records"]) != coverage["registrations"]:
        raise ValueError("LD-1 registration count differs from the reconciled cache")
    check_registrations(json.loads(reg_path.read_text()) if reg_path.exists() else {"records": []},
                        registrations["records"])
    retrieved_at = meta["retrieved_at"]
    collapsed = collapse_amendments(read_jsonl(RAW_PATH))
    seen_uuid = set()
    annotated = []
    for filing in collapsed:
        if filing["filing_uuid"] in seen_uuid:
            continue
        seen_uuid.add(filing["filing_uuid"])
        row = annotate(filing, known_bills)
        if row["period_id"]:
            annotated.append(row)

    kept = [r for r in annotated if r["categories"]]
    if len(kept) != coverage["reports"] or len(kept) != len(collapsed):
        raise ValueError("Reconciled LD-2 counts changed. Review IDs, periods and issue text.")
    for r in kept:
        r["excerpt"] = excerpt_for(r, r["categories"])

    present_periods = [
        {"id": pid, "year": year, "period": period, "label": label}
        for pid, year, period, label in PERIODS
        if any(r["period_id"] == pid for r in kept)
    ]
    period_ids = [p["id"] for p in present_periods]
    if period_ids != [p[0] for p in PERIODS]:
        raise ValueError("Missing one or more reporting periods")
    latest_period = period_ids[-1]
    prior_period = period_ids[-2] if len(period_ids) >= 2 else None
    yoy_candidate = f"{int(latest_period[:4]) - 1}{latest_period[4:]}"
    yoy_period = yoy_candidate if yoy_candidate in period_ids else None
    first_period = period_ids[0]
    trailing4 = set(period_ids[-4:])

    by_company: dict[str, list[dict]] = defaultdict(list)
    for r in kept:
        by_company[r["company_slug"]].append(r)

    company_meta: dict[str, dict] = {}
    company_quarters: dict[tuple[str, str], dict] = {}

    for slug, rows in by_company.items():
        forced_type = next((r["forced_type"] for r in rows if r["forced_type"]), None)
        display_name = rows[0]["company_display"]
        descriptions, seen_desc = [], set()
        for r in rows:
            d = clean_text(r.get("client_description"))
            if d and d.lower() not in seen_desc:
                seen_desc.add(d.lower())
                descriptions.append(d)
        issue_codes: Counter[str] = Counter()
        for r in rows:
            for a in r.get("activities") or []:
                if a.get("code"):
                    issue_codes[a["code"]] += 1
        org_type = classify_org(rows[0]["classification_name"], forced_type, descriptions, issue_codes)

        by_p: dict[str, list[dict]] = defaultdict(list)
        for r in rows:
            by_p[r["period_id"]].append(r)

        period_summary: dict[str, dict] = {}
        for pid in period_ids:
            prows = by_p.get(pid)
            if not prows:
                continue
            amount, basis, counted = quarter_total(prows)
            entry = {
                "amount": round(amount, 2),
                "filingCount": len(prows),
                "countedFilings": counted,
                "basis": basis,
                "reported": counted > 0,
                "categories": sorted({c for r in prows for c in r["categories"]}),
                "lobbiedHouse": any(r["lobbied_house"] for r in prows),
                "lobbiedSenate": any(r["lobbied_senate"] for r in prows),
                "bills": sorted({b for r in prows for b in r["bills"]}),
            }
            period_summary[pid] = entry
            company_quarters[(slug, pid)] = {"slug": slug, "name": display_name, "orgType": org_type, "periodId": pid, **entry}

        def amount_at(pid: str | None) -> float:
            return period_summary.get(pid, {}).get("amount", 0.0) if pid else 0.0

        def comparable(a: str | None, b: str | None) -> bool:
            """Two quarters compare only when both totals rest on the same reporting basis."""
            if not a or not b or a not in period_summary or b not in period_summary:
                return False
            return (period_summary[a]["reported"] and period_summary[b]["reported"]
                    and period_summary[a]["basis"] == period_summary[b]["basis"])

        latest_amt, prior_amt = amount_at(latest_period), amount_at(prior_period)
        yoy_amt, first_amt = amount_at(yoy_period), amount_at(first_period)

        agency_counter: Counter[str] = Counter()
        firm_amounts: dict[str, dict] = {}
        lobbyist_names: set[str] = set()
        for r in rows:
            for ag in r["agencies"]:
                agency_counter[ag] += 1
            for person in r["lobbyists"]:
                lobbyist_names.add(person["name"])
            if r["amount_kind"] == "income":
                reg_name = clean_text(r.get("registrant_name")) or "Unknown firm"
                firm = firm_amounts.setdefault(reg_name, {"name": reg_name, "amount": 0.0, "filingCount": 0})
                firm["amount"] += r["amount"] or 0.0
                firm["filingCount"] += 1

        best_desc = next((d for d in descriptions if not re.search(r"government affairs|lobbying firm|public affairs firm", d, re.I)), "")
        best_desc = best_desc or (descriptions[0] if descriptions else "")
        lobbied_house = any(r["lobbied_house"] for r in rows)
        lobbied_senate = any(r["lobbied_senate"] for r in rows)

        company_meta[slug] = {
            "slug": slug,
            "name": display_name,
            "orgType": org_type,
            "description": best_desc,
            "aliases": sorted({clean_text(r.get("client_name")) for r in rows if clean_text(r.get("client_name"))})[:8],
            "categories": sorted({c for r in rows for c in r["categories"]}),
            "lobbiedHouse": lobbied_house,
            "lobbiedSenate": lobbied_senate,
            "lobbiedCongress": lobbied_house or lobbied_senate,
            "latestAmount": round(latest_amt, 2),
            "priorAmount": round(prior_amt, 2),
            "yoyAmount": round(yoy_amt, 2),
            "firstAmount": round(first_amt, 2),
            "trailing4Amount": round(sum(e["amount"] for pid, e in period_summary.items() if pid in trailing4), 2),
            "allPeriodAmount": round(sum(e["amount"] for e in period_summary.values()), 2),
            "qoqDelta": round(latest_amt - prior_amt, 2) if comparable(latest_period, prior_period) else None,
            "qoqPct": pct(latest_amt, prior_amt) if comparable(latest_period, prior_period) else None,
            "yoyPct": pct(latest_amt, yoy_amt) if comparable(latest_period, yoy_period) else None,
            "periodGrowthPct": pct(latest_amt, first_amt) if latest_period != first_period and comparable(latest_period, first_period) else None,
            "filingCount": len(rows),
            "activeQuarters": len(period_summary),
            "outsideFirmCount": len(firm_amounts),
            "lobbyistCount": len(lobbyist_names),
            "topAgencies": [name for name, _ in agency_counter.most_common(6)],
            "bills": sorted({b for r in rows for b in r["bills"]}),
            "firms": sorted(
                [{"name": f["name"], "amount": round(f["amount"], 2), "filingCount": f["filingCount"]} for f in firm_amounts.values()],
                key=lambda f: (f["amount"], f["filingCount"]),
                reverse=True,
            )[:12],
            "byPeriod": period_summary,
        }

    scopes = {
        "tech-company": {"tech-company", "venture"},
        "tech-all": {"tech-company", "venture", "tech-association"},
        "all": {"tech-company", "venture", "tech-association", "nonprofit", "other"},
    }
    totals_by_scope: dict[str, list[dict]] = {}
    for scope_key, allowed in scopes.items():
        totals, prior_slugs = [], None
        for pid in period_ids:
            rows = [q for q in company_quarters.values() if q["periodId"] == pid and q["orgType"] in allowed]
            filings_here = [r for r in kept if r["period_id"] == pid and company_meta[r["company_slug"]]["orgType"] in allowed]
            slugs = {q["slug"] for q in rows}
            congress = [q for q in rows if q["lobbiedHouse"] or q["lobbiedSenate"]]
            totals.append(
                {
                    "categoryId": "ai",
                    "periodId": pid,
                    "amount": round(sum(q["amount"] for q in rows), 2),
                    "clientCount": len(rows),
                    "filingCount": len(filings_here),
                    "congressAmount": round(sum(q["amount"] for q in congress), 2),
                    "congressClientCount": len(congress),
                    "newClientCount": len(slugs - prior_slugs) if prior_slugs is not None else 0,
                }
            )
            prior_slugs = slugs
        totals_by_scope[scope_key] = totals

    agency_counts: Counter[str] = Counter()
    for r in kept:
        if company_meta[r["company_slug"]]["orgType"] in ("tech-company", "venture"):
            agency_counts.update(r["agencies"])

    snapshot_filings = [
        {
            "uuid": r["filing_uuid"],
            "companySlug": r["company_slug"],
            "companyName": company_meta[r["company_slug"]]["name"],
            "orgType": company_meta[r["company_slug"]]["orgType"],
            "clientName": clean_text(r.get("client_name")) or company_meta[r["company_slug"]]["name"],
            "registrantName": clean_text(r.get("registrant_name")) or "Unknown registrant",
            "periodId": r["period_id"],
            "posted": r.get("dt_posted"),
            "amount": r["amount"],
            "amountKind": r["amount_kind"],
            "categories": r["categories"],
            "lobbiedHouse": r["lobbied_house"],
            "lobbiedSenate": r["lobbied_senate"],
            "agencies": r["agencies"],
            "aiContactHouse": r["ai_contact_house"],
            "aiContactSenate": r["ai_contact_senate"],
            "formType": r["filing_type"],
            "amountStatus": r["amount_status"],
            "expenseMethod": r.get("expense_method"),
            "registrantId": r.get("registrant_id"),
            "clientId": r.get("client_id"),
            "houseDocument": r["house_document"],
            "houseId": r["house_id"],
            "activitySource": r["activity_source"],
            "replaces": r["replaces"],
            "replacedUuids": r.get("replaced_uuids", []),
            "excerpt": r["excerpt"],
            "selfFiled": r.get("self_filed"),
            "matchedPhrase": next(m.group() for _, patterns in COMPILED for rx in patterns if (m := rx.search(r["excerpt"]))),
            "documentUrl": r.get("document_url") or f"https://lda.gov/filings/public/filing/{r['filing_uuid']}/print/",
        }
        for r in sorted(kept, key=lambda r: r.get("dt_posted") or "", reverse=True)
    ]

    companies_sorted = sorted(company_meta.values(), key=lambda c: (c["latestAmount"], c["trailing4Amount"], c["allPeriodAmount"]), reverse=True)
    snapshot = {
        "retrievedAt": retrieved_at,
        "sourceName": "LDA.gov, U.S. Senate Office of Public Records",
        "sourceUrl": "https://lda.gov/",
        "citation": "Senate Office of Public Records cannot vouch for the data or analyses derived from these data after the data have been retrieved from LDA.gov.",
        "amountNote": "All-issue lobbying total for the quarter, on filings that discuss AI. LD-2 reports do not split dollars by issue.",
        "periods": present_periods,
        "latestPeriodId": latest_period,
        "categories": [{**{k: c[k] for k in ("id", "name", "shortName", "summary")}, "topAgencies": [n for n, _ in agency_counts.most_common(6)]} for c in CATEGORIES],
        "totalsByScope": totals_by_scope,
        "companies": companies_sorted,
        "filings": snapshot_filings,
        "filingCount": len(snapshot_filings),
    }
    retired_path = OUT_PATH.with_name("lda-retired-profiles.json")
    previous = json.loads(retired_path.read_text()) if retired_path.exists() else {}
    save(retired_path, retired_profiles(snapshot, meta.get("retired", []), previous))
    save(OUT_PATH, snapshot)
    save(OUT_PATH.with_name("lda-coverage.json"), coverage)
    review = json.loads((CACHE / "coverage.json").read_text())
    related = review["relatedCandidates"]
    if (review["periods"] != coverage["periods"] or len(related) != coverage["related"]
            or len({r["houseDocument"] for r in related}) != len(related)):
        raise ValueError("House review records and reconciled release differ")
    save(OUT_PATH.with_name("lda-related.json"), sorted(related, key=lambda r: r["signedLocal"], reverse=True))
    save(reg_path, registrations)
    print(f"wrote {OUT_PATH} filings={len(snapshot_filings)} companies={len(companies_sorted)}")


if __name__ == "__main__":
    main()

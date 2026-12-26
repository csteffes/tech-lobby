#!/usr/bin/env python3
"""Classify downloaded LDA filings and write the Congress Tracker snapshot."""

from __future__ import annotations

import html
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW_PATH = Path("/tmp/lda-ingest/filings.jsonl")
META_PATH = Path("/tmp/lda-ingest/meta.json")
STATE_PATH = Path("/tmp/lda-ingest/state.json")
OUT_PATH = ROOT / "data" / "snapshot.json"

PERIODS = [
    ("2025-q1", 2025, "first_quarter", "2025 Q1"),
    ("2025-q2", 2025, "second_quarter", "2025 Q2"),
    ("2025-q3", 2025, "third_quarter", "2025 Q3"),
    ("2025-q4", 2025, "fourth_quarter", "2025 Q4"),
    ("2026-q1", 2026, "first_quarter", "2026 Q1"),
    ("2026-q2", 2026, "second_quarter", "2026 Q2"),
    ("2026-q3", 2026, "third_quarter", "2026 Q3"),
]

CATEGORIES = [
    {
        "id": "ai",
        "name": "Artificial intelligence",
        "shortName": "AI",
        "summary": "Filings that discuss artificial intelligence, machine learning, or generative models.",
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
    {
        "id": "semiconductors",
        "name": "Semiconductors",
        "shortName": "Chips",
        "summary": "Filings about chips, semiconductor manufacturing, and the CHIPS Act.",
        "patterns": [
            r"semiconductors?",
            r"microelectronics?",
            r"chips and science",
            r"chips act",
            r"chipmakers?",
            r"integrated circuits?",
            r"advanced chips?",
        ],
    },
    {
        "id": "cloud",
        "name": "Cloud and data centers",
        "shortName": "Cloud",
        "summary": "Filings about cloud computing, hyperscale infrastructure, and data centers.",
        "patterns": [
            r"data centers?",
            r"data centres?",
            r"cloud computing",
            r"hyperscale",
            r"\bcloud\b",
        ],
    },
    {
        "id": "cybersecurity",
        "name": "Cybersecurity",
        "shortName": "Cyber",
        "summary": "Filings about cybersecurity, ransomware, and cyber defense.",
        "patterns": [
            r"cybersecurity",
            r"cyber security",
            r"ransomware",
            r"cyberattacks?",
            r"cyber attacks?",
            r"\bcyber\b",
            r"\bcisa\b",
        ],
    },
    {
        "id": "telecom",
        "name": "Telecommunications",
        "shortName": "Telecom",
        "summary": "Filings about broadband, spectrum, wireless networks, and telecom policy.",
        "patterns": [
            r"telecommunications?",
            r"broadband",
            r"\b5g\b",
            r"\b6g\b",
            r"net neutrality",
            r"radio spectrum",
            r"spectrum auction",
            r"spectrum license",
            r"wireless spectrum",
        ],
    },
    {
        "id": "crypto",
        "name": "Crypto and digital assets",
        "shortName": "Crypto",
        "summary": "Filings about cryptocurrency, stablecoins, blockchain, and digital assets.",
        "patterns": [
            r"cryptocurrenc(?:y|ies)",
            r"\bcrypto\b",
            r"digital assets?",
            r"stablecoins?",
            r"virtual currency",
            r"\bbitcoin\b",
            r"blockchain",
        ],
    },
    {
        "id": "autonomous-vehicles",
        "name": "Autonomous vehicles",
        "shortName": "Autonomous",
        "summary": "Filings about self-driving cars, robotaxis, and automated driving.",
        "patterns": [
            r"autonomous vehicles?",
            r"self[- ]driving",
            r"automated driving",
            r"driverless",
            r"robotaxis?",
            r"autonomous trucks?",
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
    (re.compile(r"^NVIDIA\b"), "Nvidia", "tech-company"),
    (re.compile(r"^ANTHROPIC\b"), "Anthropic", "tech-company"),
    (re.compile(r"^OPENAI\b"), "OpenAI", "tech-company"),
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
    (re.compile(r"^X CORP\b"), "X Corp.", "tech-company"),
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
    (re.compile(r"^A16Z\b|^ANDREESSEN HOROWITZ\b"), "a16z (Andreessen Horowitz)", "tech-company"),
    (re.compile(r"^PARADIGM OPERATIONS\b"), "Paradigm", "tech-company"),
    (re.compile(r"^SB GROUP US\b|^SOFTBANK\b"), "SoftBank Group", "tech-company"),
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
    (re.compile(r"^AMERICANS FOR RESPONSIBLE INNOVATION\b"), "Americans for Responsible Innovation", "tech-association"),
    (re.compile(r"^THE AI POLICY NETWORK\b"), "The AI Policy Network", "tech-association"),
    (re.compile(r"^COMPETITIVE CARRIERS ASSOCIATION\b"), "Competitive Carriers Association", "tech-association"),
    (re.compile(r"^NATIONAL TELECOMMUNICATIONS COOPERATIVE\b|^NTCA\b"), "NTCA - The Rural Broadband Association", "tech-association"),
    (re.compile(r"^NATIONAL VENTURE CAPITAL ASSOCIATION\b"), "National Venture Capital Association (NVCA)", "tech-association"),
    (re.compile(r"^NETCHOICE\b"), "NetChoice", "tech-association"),
    (re.compile(r"^COMPUTER & COMMUNICATIONS INDUSTRY\b|^CCIA\b"), "Computer & Communications Industry Association (CCIA)", "tech-association"),
    (re.compile(r"^CONSUMER TECHNOLOGY ASSOCIATION\b"), "Consumer Technology Association (CTA)", "tech-association"),
    (re.compile(r"^DEFI EDUCATION FUND\b"), "DeFi Education Fund", "tech-association"),
    (re.compile(r"^COIN CENTER\b"), "Coin Center", "tech-association"),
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
        if stripped in acronyms or (len(stripped) <= 3 and stripped.isalpha() and stripped not in {"THE", "AND", "FOR", "INC", "LTD"}):
            out.append(word)
        elif idx > 0 and word.lower() in small:
            out.append(word.lower())
        else:
            out.append(word.capitalize())
    return " ".join(out)


def canonicalize_company(raw_name: str) -> tuple[str, str, str | None]:
    """Return (canonical_key, display_name, forced_org_type)."""
    cleaned = normalize_raw_name(raw_name)
    upper = cleaned.upper()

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
    parts = [clean_text(filing.get("client_description"))]
    for activity in filing.get("activities") or []:
        parts.append(clean_text(activity.get("issue")))
        parts.append(clean_text(activity.get("description")))
    return "\n".join(parts)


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
        return chosen[:257].rstrip() + "..."
    return chosen


def period_id(year: int, period: str) -> str | None:
    for item_id, item_year, item_period, _label in PERIODS:
        if item_year == year and item_period == period:
            return item_id
    return None


def main() -> None:
    if not RAW_PATH.exists():
        raise SystemExit(f"missing raw filings at {RAW_PATH}")

    filings = []
    with RAW_PATH.open(encoding="utf-8") as handle:
        for line in handle:
            if line.strip():
                filings.append(json.loads(line))

    retrieved_at = None
    if META_PATH.exists():
        retrieved_at = json.loads(META_PATH.read_text()).get("retrieved_at")
    if not retrieved_at and filings:
        retrieved_at = filings[0].get("retrieved_at")

    completed_periods = None
    if STATE_PATH.exists() and not META_PATH.exists():
        completed_periods = set(json.loads(STATE_PATH.read_text()).get("done") or [])

    classified = []
    for filing in filings:
        pid = period_id(int(filing["filing_year"]), filing["filing_period"])
        if not pid:
            continue
        if completed_periods is not None:
            key = f"{filing['filing_year']}:{filing['filing_period']}"
            if key not in completed_periods:
                continue
        categories = match_categories(filing_text(filing))
        if not categories:
            continue
        income = money(filing.get("income"))
        expenses = money(filing.get("expenses"))
        if expenses is not None:
            amount = expenses
            amount_kind = "expenses"
        elif income is not None:
            amount = income
            amount_kind = "income"
        else:
            amount = None
            amount_kind = None

        raw_entities = []
        for activity in filing.get("activities") or []:
            for ent in activity.get("entities") or []:
                cleaned_ent = clean_text(ent)
                if cleaned_ent:
                    raw_entities.append(cleaned_ent)
        entity_set = set(raw_entities)
        lobbied_house = "HOUSE OF REPRESENTATIVES" in entity_set
        lobbied_senate = "SENATE" in entity_set
        agencies = sorted(
            {
                ent
                for ent in entity_set
                if ent not in ("HOUSE OF REPRESENTATIVES", "SENATE")
            }
        )

        slug, display_name, forced_type = canonicalize_company(filing.get("client_name") or "")

        classified.append(
            {
                **filing,
                "period_id": pid,
                "categories": categories,
                "amount": amount,
                "amount_kind": amount_kind,
                "excerpt": excerpt_for(filing, categories),
                "company_slug": slug,
                "company_display": display_name,
                "forced_type": forced_type,
                "lobbied_house": lobbied_house,
                "lobbied_senate": lobbied_senate,
                "agencies": agencies,
            }
        )

    # Deduplicate amendments per (registrant_id, client_id, year, period)
    latest: dict[tuple, dict] = {}
    for filing in classified:
        key = (
            filing.get("registrant_id"),
            filing.get("client_id"),
            filing.get("filing_year"),
            filing.get("filing_period"),
        )
        current = latest.get(key)
        if current is None or (filing.get("dt_posted") or "") >= (current.get("dt_posted") or ""):
            latest[key] = filing
    kept = list(latest.values())

    present_periods = [
        {"id": pid, "year": year, "period": period, "label": label}
        for pid, year, period, label in PERIODS
        if any(filing["period_id"] == pid for filing in kept)
    ]
    period_ids = [p["id"] for p in present_periods]
    latest_period = period_ids[-1] if period_ids else PERIODS[-1][0]
    prior_period = period_ids[-2] if len(period_ids) >= 2 else None
    yoy_period = (
        f"{int(latest_period[:4]) - 1}{latest_period[4:]}"
        if f"{int(latest_period[:4]) - 1}{latest_period[4:]}" in period_ids
        else None
    )
    first_period = period_ids[0] if period_ids else latest_period
    trailing4_periods = set(period_ids[-4:])

    # Group all kept filings by canonical company_slug to resolve orgType & company profiles
    by_company: dict[str, list[dict]] = defaultdict(list)
    for filing in kept:
        by_company[filing["company_slug"]].append(filing)

    company_meta: dict[str, dict] = {}
    company_quarters: dict[tuple[str, str], dict] = {}

    for slug, rows in by_company.items():
        forced_type = next((r["forced_type"] for r in rows if r["forced_type"]), None)
        display_name = rows[0]["company_display"]
        descriptions = []
        seen_desc = set()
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

        org_type = classify_org(display_name, forced_type, descriptions, issue_codes)

        # Group by period to reconcile self-filed expenses vs outside-firm income without double counting
        by_p: dict[str, list[dict]] = defaultdict(list)
        for r in rows:
            by_p[r["period_id"]].append(r)

        period_summary: dict[str, dict] = {}
        for pid in period_ids:
            prows = by_p.get(pid)
            if not prows:
                continue
            expense_rows = [r for r in prows if r["amount_kind"] == "expenses" and r["amount"] is not None]
            income_rows = [r for r in prows if r["amount_kind"] == "income" and r["amount"] is not None]
            if expense_rows:
                # Prefer self-filed expenses, which already include outside-firm fees under LDA rules
                amount = sum(r["amount"] for r in expense_rows)
                basis = "expenses"
            else:
                amount = sum(r["amount"] for r in income_rows)
                basis = "income"

            p_cats = sorted({cat for r in prows for cat in r["categories"]})
            p_house = any(r["lobbied_house"] for r in prows)
            p_senate = any(r["lobbied_senate"] for r in prows)

            entry = {
                "amount": round(amount, 2),
                "filingCount": len(prows),
                "basis": basis,
                "categories": p_cats,
                "lobbiedHouse": p_house,
                "lobbiedSenate": p_senate,
            }
            period_summary[pid] = entry
            company_quarters[(slug, pid)] = {
                "slug": slug,
                "name": display_name,
                "orgType": org_type,
                "periodId": pid,
                **entry,
            }

        latest_amt = period_summary.get(latest_period, {}).get("amount", 0.0)
        prior_amt = period_summary.get(prior_period, {}).get("amount", 0.0) if prior_period else 0.0
        yoy_amt = period_summary.get(yoy_period, {}).get("amount", 0.0) if yoy_period else 0.0
        first_amt = period_summary.get(first_period, {}).get("amount", 0.0)
        trailing4_amt = round(
            sum(entry["amount"] for pid, entry in period_summary.items() if pid in trailing4_periods),
            2,
        )
        all_amt = round(sum(entry["amount"] for entry in period_summary.values()), 2)

        qoq_delta = round(latest_amt - prior_amt, 2) if prior_period else None
        qoq_pct = round(((latest_amt - prior_amt) / prior_amt) * 100, 1) if prior_amt > 0 else None
        yoy_pct = round(((latest_amt - yoy_amt) / yoy_amt) * 100, 1) if yoy_amt > 0 else None
        period_growth_pct = (
            round(((latest_amt - first_amt) / first_amt) * 100, 1)
            if first_amt > 0 and latest_period != first_period
            else None
        )

        agency_counter: Counter[str] = Counter()
        firm_amounts: dict[str, dict] = {}
        aliases = sorted({clean_text(r.get("client_name")) for r in rows if clean_text(r.get("client_name"))})

        for r in rows:
            for ag in r["agencies"]:
                agency_counter[ag] += 1
            if r["amount_kind"] == "income":
                reg_name = clean_text(r.get("registrant_name")) or "Unknown firm"
                if reg_name not in firm_amounts:
                    firm_amounts[reg_name] = {"name": reg_name, "amount": 0.0, "filingCount": 0}
                firm_amounts[reg_name]["amount"] += r["amount"] or 0.0
                firm_amounts[reg_name]["filingCount"] += 1

        top_firms = sorted(
            [
                {"name": item["name"], "amount": round(item["amount"], 2), "filingCount": item["filingCount"]}
                for item in firm_amounts.values()
            ],
            key=lambda item: (item["amount"], item["filingCount"]),
            reverse=True,
        )[:12]

        all_cats = sorted({cat for r in rows for cat in r["categories"]})
        lobbied_house = any(r["lobbied_house"] for r in rows)
        lobbied_senate = any(r["lobbied_senate"] for r in rows)

        best_desc = ""
        for d in descriptions:
            if not re.search(r"government affairs|lobbying firm|public affairs firm", d, re.I):
                best_desc = d
                break
        if not best_desc and descriptions:
            best_desc = descriptions[0]

        company_meta[slug] = {
            "slug": slug,
            "name": display_name,
            "orgType": org_type,
            "description": best_desc,
            "aliases": aliases[:8],
            "categories": all_cats,
            "lobbiedHouse": lobbied_house,
            "lobbiedSenate": lobbied_senate,
            "lobbiedCongress": lobbied_house or lobbied_senate,
            "latestAmount": round(latest_amt, 2),
            "priorAmount": round(prior_amt, 2),
            "yoyAmount": round(yoy_amt, 2),
            "firstAmount": round(first_amt, 2),
            "trailing4Amount": trailing4_amt,
            "allPeriodAmount": all_amt,
            "qoqDelta": qoq_delta,
            "qoqPct": qoq_pct,
            "yoyPct": yoy_pct,
            "periodGrowthPct": period_growth_pct,
            "filingCount": len(rows),
            "activeQuarters": len(period_summary),
            "outsideFirmCount": len(firm_amounts),
            "topAgencies": [name for name, _ in agency_counter.most_common(6)],
            "firms": top_firms,
            "byPeriod": period_summary,
        }

    # Build scoped category totals: tech-company, tech-all (tech-company + tech-association), all
    scopes = {
        "tech-company": {"tech-company"},
        "tech-all": {"tech-company", "tech-association"},
        "all": {"tech-company", "tech-association", "other"},
    }

    totals_by_scope: dict[str, list[dict]] = {}
    for scope_key, allowed_types in scopes.items():
        scope_totals = []
        for category in CATEGORIES:
            prior_slugs: set[str] | None = None
            for pid in period_ids:
                matching_companies = [
                    row
                    for row in company_quarters.values()
                    if row["periodId"] == pid
                    and row["orgType"] in allowed_types
                    and category["id"] in row["categories"]
                ]
                matching_filings = [
                    r
                    for r in kept
                    if r["period_id"] == pid
                    and company_meta[r["company_slug"]]["orgType"] in allowed_types
                    and category["id"] in r["categories"]
                ]
                current_slugs = {row["slug"] for row in matching_companies}
                new_clients = len(current_slugs - prior_slugs) if prior_slugs is not None else 0
                prior_slugs = current_slugs

                congress_companies = [
                    row for row in matching_companies if row["lobbiedHouse"] or row["lobbiedSenate"]
                ]
                scope_totals.append(
                    {
                        "categoryId": category["id"],
                        "periodId": pid,
                        "amount": round(sum(row["amount"] for row in matching_companies), 2),
                        "clientCount": len(matching_companies),
                        "filingCount": len(matching_filings),
                        "congressAmount": round(sum(row["amount"] for row in congress_companies), 2),
                        "congressClientCount": len(congress_companies),
                        "newClientCount": new_clients,
                    }
                )
        totals_by_scope[scope_key] = scope_totals

    # Category-level top agencies (across all periods, for tech companies)
    category_agencies: dict[str, list[str]] = {}
    for category in CATEGORIES:
        ag_count: Counter[str] = Counter()
        for r in kept:
            if category["id"] in r["categories"] and company_meta[r["company_slug"]]["orgType"] == "tech-company":
                for ag in r["agencies"]:
                    ag_count[ag] += 1
        category_agencies[category["id"]] = [name for name, _ in ag_count.most_common(6)]

    # Compact filings list
    snapshot_filings = []
    for filing in sorted(kept, key=lambda row: (row.get("dt_posted") or ""), reverse=True):
        meta = company_meta[filing["company_slug"]]
        snapshot_filings.append(
            {
                "uuid": filing["filing_uuid"],
                "companySlug": meta["slug"],
                "companyName": meta["name"],
                "orgType": meta["orgType"],
                "clientName": clean_text(filing.get("client_name")) or meta["name"],
                "registrantName": clean_text(filing.get("registrant_name")) or "Unknown registrant",
                "periodId": filing["period_id"],
                "posted": filing.get("dt_posted"),
                "amount": filing["amount"],
                "amountKind": filing["amount_kind"],
                "categories": filing["categories"],
                "lobbiedHouse": filing["lobbied_house"],
                "lobbiedSenate": filing["lobbied_senate"],
                "agencies": filing["agencies"][:4],
                "excerpt": filing["excerpt"],
                "documentUrl": filing.get("document_url")
                or f"https://lda.gov/filings/public/filing/{filing['filing_uuid']}/print/",
            }
        )

    companies_sorted = sorted(
        company_meta.values(),
        key=lambda c: (c["latestAmount"], c["trailing4Amount"], c["allPeriodAmount"]),
        reverse=True,
    )

    snapshot = {
        "retrievedAt": retrieved_at,
        "sourceName": "LDA.gov, U.S. Senate Office of Public Records",
        "sourceUrl": "https://lda.gov/",
        "citation": "Senate Office of Public Records cannot vouch for the data or analyses derived from these data after the data have been retrieved from LDA.gov.",
        "periods": present_periods,
        "latestPeriodId": latest_period,
        "categories": [
            {
                "id": category["id"],
                "name": category["name"],
                "shortName": category["shortName"],
                "summary": category["summary"],
                "topAgencies": category_agencies[category["id"]],
            }
            for category in CATEGORIES
        ],
        "totalsByScope": totals_by_scope,
        "companies": companies_sorted,
        "filings": snapshot_filings,
        "filingCount": len(snapshot_filings),
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(snapshot, ensure_ascii=False))
    print(
        f"wrote {OUT_PATH} filings={len(snapshot_filings)} companies={len(companies_sorted)} "
        f"tech_companies={sum(1 for c in companies_sorted if c['orgType'] == 'tech-company')} "
        f"tech_assocs={sum(1 for c in companies_sorted if c['orgType'] == 'tech-association')}"
    )


if __name__ == "__main__":
    main()

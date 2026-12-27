#!/usr/bin/env python3
"""Refresh unreviewed company marks while preserving Lobbied's verified assets."""

from __future__ import annotations

import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SNAPSHOT = ROOT / "data" / "snapshot.json"
LOGO_DIR = ROOT / "public" / "logos"
MANIFEST = ROOT / "data" / "company-logos.json"
# Reviewed PNGs are shipped with the site. Source URLs document provenance
# only. A null entry blocks a known false match until a brand is confirmed.
REVIEWED = json.loads((ROOT / "scripts" / "reviewed_logos.json").read_text())

UA = "CongressTracker/1.0 (logo lookup; lobbying disclosure viewer)"

# Prefer the operating brand domain when the LDA client name is a legal or holding name.
DOMAIN_OVERRIDES = {
    "meta-platforms": "meta.com",
    "amazon": "amazon.com",
    "google": "google.com",
    "apple": "apple.com",
    "oracle": "oracle.com",
    "verizon": "verizon.com",
    "at-t": "att.com",
    "t-mobile": "t-mobile.com",
    "comcast": "corporate.comcast.com",
    "microsoft": "microsoft.com",
    "charter-communications": "charter.com",
    "nvidia": "nvidia.com",
    "anthropic": "anthropic.com",
    "sk-americas-sk-hynix": "skhynix.com",
    "openai": "openai.com",
    "dell-technologies": "dell.com",
    "qualcomm": "qualcomm.com",
    "salesforce": "salesforce.com",
    "leidos": "leidos.com",
    "cisco-systems": "cisco.com",
    "intel": "intel.com",
    "coinbase": "coinbase.com",
    "hewlett-packard-enterprise": "hpe.com",
    "hp-inc": "hp.com",
    "netflix": "netflix.com",
    "amd": "amd.com",
    "samsung-electronics": "samsung.com",
    "waymo": "waymo.com",
    "uber-technologies": "uber.com",
    "intuit": "intuit.com",
    "spacex": "spacex.com",
    "palo-alto-networks": "paloaltonetworks.com",
    "binance": "binance.com",
    "sap": "sap.com",
    "lumen-technologies": "lumen.com",
    "accenture": "accenture.com",
    "tesla": "tesla.com",
    "doordash": "doordash.com",
    "echostar-dish-network": "dish.com",
    "ibm": "ibm.com",
    "adobe": "adobe.com",
    "broadcom": "broadcom.com",
    "micron-technology": "micron.com",
    "texas-instruments": "ti.com",
    "applied-materials": "appliedmaterials.com",
    "lam-research": "lamresearch.com",
    "asml": "asml.com",
    "arm": "arm.com",
    "sony": "sony.com",
    "nokia": "nokia.com",
    "ericsson": "ericsson.com",
    "huawei": "huawei.com",
    "tiktok": "tiktok.com",
    "bytedance": "bytedance.com",
    "x": "x.com",
    "twitter": "x.com",
    "snap": "snap.com",
    "pinterest": "pinterest.com",
    "reddit": "reddit.com",
    "linkedin": "linkedin.com",
    "airbnb": "airbnb.com",
    "lyft": "lyft.com",
    "stripe": "stripe.com",
    "paypal": "paypal.com",
    "block": "block.xyz",
    "square": "squareup.com",
    "robinhood": "robinhood.com",
    "kraken": "kraken.com",
    "ripple": "ripple.com",
    "circle": "circle.com",
    "anduril": "anduril.com",
    "palantir": "palantir.com",
    "scale-ai": "scale.com",
    "databricks": "databricks.com",
    "snowflake": "snowflake.com",
    "cloudflare": "cloudflare.com",
    "crowdstrike": "crowdstrike.com",
    "okta": "okta.com",
    "zoom": "zoom.com",
    "shopify": "shopify.com",
    "spotify": "spotify.com",
    "ebay": "ebay.com",
    "walmart": "walmart.com",
    "target": "target.com",
    "disney": "disney.com",
    "paramount": "paramount.com",
    "warner-bros-discovery": "wbd.com",
    "fox": "foxcorporation.com",
    "nbcuniversal": "nbcuniversal.com",
    "lockheed-martin": "lockheedmartin.com",
    "boeing": "boeing.com",
    "rtx": "rtx.com",
    "northrop-grumman": "northropgrumman.com",
    "general-dynamics": "gd.com",
    "ctia-the-wireless-association": "ctia.org",
    "ncta-the-internet-television-association": "ncta.com",
    "software-information-industry-association-siia": "siia.net",
    "entertainment-software-association": "theesa.com",
    "consumer-technology-association-cta": "cta.tech",
    "information-technology-industry-council-iti": "itic.org",
    "national-venture-capital-association-nvca": "nvca.org",
    "ustelecom": "ustelecom.org",
    "data-center-coalition": "datacentercoalition.org",
    "technet": "technet.org",
    "semiconductor-industry-association-sia": "semiconductors.org",
    "bsa-the-software-alliance": "bsa.org",
    "semi": "semi.org",
    "paradigm": "paradigm.xyz",
    "booz-allen-hamilton": "boozallen.com",
    "a16z-andreessen-horowitz": "a16z.com",
    "cox-communications": "cox.com",
    "sas-institute": "sas.com",
    "kla-corporation": "kla.com",
    "onsemi-on-semiconductor-corporation": "onsemi.com",
    "american-petroleum-institute": "api.org",
    "mortgage-bankers-association": "mba.org",
    "associated-builders-and-contractors": "abc.org",
    "national-education-association": "nea.org",
    "americans-for-prosperity": "americansforprosperity.org",
    "jewish-federations-of-north-america": "jewishfederations.org",
    "society-for-human-resource-management": "shrm.org",
    "american-federation-of-teachers": "aft.org",
    "university-of-colorado": "colorado.edu",
    "massachusetts-institute-of-technology": "mit.edu",
    "epic-systems": "epic.com",
    "the-ohio-state-university": "osu.edu",
    "university-of-georgia": "uga.edu",
    "indiana-university": "iu.edu",
    "university-of-illinois": "illinois.edu",
    "cfa-institute": "cfainstitute.org",
    "vantage-data-centers-management-company": "vantagedatacenters.com",
    "nebius-group-n-v": "nebius.com",
    "lincoln-national": "lincolnfinancial.com",
    "international-brotherhood-of-electrical-workers": "ibew.org",
    "international-union-of-operating-engineers": "iuoe.org",
    "globalfoundries": "gf.com",
    "lg-electronics": "lg.com",
    "d-wave-government": "dwavesys.com",
    "american-medical-association": "ama-assn.org",
    "america-s-health-insurance-plans-inc-ahip": "ahip.org",
    "koch-government-affairs": "kochind.com",
    "pacific-gas-and-electric": "pge.com",
    "securities-industry-and-financial-markets-association": "sifma.org",
    "johnson-johnson-services": "jnj.com",
    "recording-industry-association-of-america": "riaa.com",
    "constellation-energy-generation": "constellationenergy.com",
    "chevron-u-s-a": "chevron.com",
    "paramount-skydance": "paramount.com",
    "american-property-casualty-insurance-association": "apci.org",
    "1x-technologies": "1x.tech",
    "armada-systems": "armada.ai",
    "avathon": "avathon.com",
    "cohere": "cohere.com",
    "coretsu": "coretsu.com",
    "duckduckgo": "duckduckgo.com",
    "ecs": "everforthecs.com",
    "elevenlabs": "elevenlabs.io",
    "leo-technologies": "leotechnologies.com",
    "lightspeed": "lsvp.com",
    "reflection-ai": "reflection.ai",
    "rune-technologies": "runetech.co",
    "serval": "serval.com",
    "smack-technologies": "smacktechnologies.com",
    "strategy": "strategy.com",
    "wiz": "wiz.io",
    "worldscape-technology": "worldscape.ai",
    "x-corp": "x.com",
}

# Use the icons published on these companies' own sites before favicon caches.
ICON_URLS = {
    "1x.tech": "https://www.1x.tech/favicon/favicon-32x32.png",
    "armada.ai": "https://www.armada.ai/assets/images/favicon/production/apple-touch-icon.png",
    "avathon.com": "https://avathon.com/brand/apple-touch-icon.png",
    "cohere.com": "https://cohere.com/apple-touch-icon.png",
    "coretsu.com": "https://www.coretsu.com/favicon.png?v=20261022",
    "everforthecs.com": "https://everforthecs.com/wp-content/uploads/2026/04/cropped-efecs-fav-1-180x180.png",
    "elevenlabs.io": "https://elevenlabs.io/apple-icon.png",
    "leotechnologies.com": "https://leotechnologies.com/wp-content/uploads/2026/02/leotech-fav-150x150.png",
    "lsvp.com": "https://lsvp.com/apple-touch-icon.png",
    "reflection.ai": "https://reflection.ai/apple-icon.png",
    "runetech.co": "https://cdn.prod.website-files.com/6a683b5250794d5ee4efca35/6a9acc6679a4329db3cf4f70_favicon_rune.png",
    "serval.com": "https://www.serval.com/apple-icon.png",
    "smacktechnologies.com": "https://framerusercontent.com/images/a5SDFPDvlsVVVZw0htIjF3l4.png",
    "wiz.io": "https://www.wiz.io/favicon.png",
    "worldscape.ai": "https://worldscape.ai/dist/img/meta/logo-mark-180x180.png",
}


JUNK_DOMAIN_BITS = (
    "jobs",
    "careers",
    "news",
    "blog",
    "wiki",
    "linkedin",
    "facebook",
    "instagram",
    "youtube",
)


def normalize(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", value.lower())


def fetch(url: str, timeout: int = 15) -> tuple[int, bytes, str]:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as response:
            return response.status, response.read(), response.headers.get("Content-Type", "")
    except urllib.error.HTTPError as err:
        return err.code, err.read() if err.fp else b"", err.headers.get("Content-Type", "") if err.headers else ""
    except Exception:
        return 0, b"", ""


def suggest(query: str) -> list[dict]:
    url = "https://autocomplete.clearbit.com/v1/companies/suggest?query=" + urllib.parse.quote(query)
    status, body, _ = fetch(url)
    if status != 200 or not body:
        return []
    try:
        data = json.loads(body.decode("utf-8"))
    except json.JSONDecodeError:
        return []
    return data if isinstance(data, list) else []


def query_variants(name: str) -> list[str]:
    cleaned = re.sub(r"\([^)]*\)", " ", name)
    cleaned = re.sub(r"\b(inc|llc|corp|corporation|company|co|ltd|plc|lp|pbc|the)\b\.?", " ", cleaned, flags=re.I)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" -/,")
    variants = [name, cleaned]
    if "/" in name:
        variants.append(name.split("/")[0].strip())
        variants.append(name.split("/")[-1].strip())
    # Drop trailing corporate descriptors that Clearbit often misses.
    shortened = re.sub(
        r"\b(platforms|technologies|technology|systems|communications|electronics|holdings|group|international|usa|americas|north america)\b",
        " ",
        cleaned,
        flags=re.I,
    )
    shortened = re.sub(r"\s+", " ", shortened).strip()
    if shortened:
        variants.append(shortened)
    seen: set[str] = set()
    ordered: list[str] = []
    for item in variants:
        key = item.lower()
        if item and key not in seen:
            seen.add(key)
            ordered.append(item)
    return ordered


def pick_domain(name: str, suggestions: list[dict]) -> str | None:
    target = normalize(name)
    if not target:
        return None
    best: tuple[int, str] | None = None
    for item in suggestions:
        domain = str(item.get("domain") or "").lower().strip()
        label = str(item.get("name") or "")
        if not domain or "." not in domain:
            continue
        if any(bit in domain for bit in JUNK_DOMAIN_BITS):
            continue
        label_norm = normalize(label)
        score = 0
        if label_norm == target:
            score += 60
        elif label_norm and (label_norm in target or target in label_norm):
            score += 28
        else:
            # Require a meaningful token overlap so "AT&T" does not become an unrelated firm.
            tokens = [normalize(tok) for tok in re.split(r"[^A-Za-z0-9]+", name) if len(normalize(tok)) >= 3]
            if not tokens or not any(tok in label_norm or tok in normalize(domain) for tok in tokens):
                continue
            score += 12
        if domain.endswith(".com"):
            score += 6
        elif domain.endswith(".org") or domain.endswith(".net"):
            score += 3
        if domain.count(".") == 1:
            score += 2
        if best is None or score > best[0]:
            best = (score, domain)
    if best and best[0] >= 28:
        return best[1]
    return None


STOP_WORDS = {"the", "of", "and", "for", "inc", "llc", "its", "a", "an", "on"}


def acronym(name: str) -> str:
    words = [word for word in re.findall(r"[A-Za-z0-9]+", name) if word.lower() not in STOP_WORDS]
    return "".join(word[0] for word in words).lower()


def domain_looks_related(name: str, domain: str) -> bool:
    host = domain.lower().split("/")[0]
    label = host.split(".")[0]
    compact_host = host.replace(".", "").replace("-", "")
    compact_name = normalize(name)
    if len(compact_name) >= 3 and compact_name in compact_host:
        return True
    if len(label) >= 4 and label in compact_name:
        return True
    tokens = [token for token in re.split(r"[^a-z0-9]+", name.lower()) if len(token) >= 3]
    if any(token in host.replace("-", "") for token in tokens):
        return True
    mark = acronym(name)
    return len(mark) >= 2 and label == mark


def resolve_domain(slug: str, name: str) -> str | None:
    if slug in DOMAIN_OVERRIDES:
        return DOMAIN_OVERRIDES[slug]
    for query in query_variants(name):
        domain = pick_domain(name, suggest(query))
        if domain:
            return domain
        time.sleep(0.05)
    return None


def image_extension(payload: bytes, content_type: str) -> str | None:
    if payload.startswith(b"\x89PNG"):
        return "png"
    if payload.startswith(b"\xff\xd8"):
        return "jpg"
    if payload.startswith(b"GIF8"):
        return "gif"
    if payload.startswith(b"RIFF") and b"WEBP" in payload[:16]:
        return "webp"
    if payload[:4] in (b"\x00\x00\x01\x00", b"\x00\x00\x02\x00"):
        return "ico"
    if "svg" in content_type:
        return "svg"
    return None


def download_logo(domain: str) -> tuple[bytes, str] | None:
    urls = [
        f"https://www.google.com/s2/favicons?domain={urllib.parse.quote(domain)}&sz=128",
        f"https://icons.duckduckgo.com/ip3/{urllib.parse.quote(domain)}.ico",
    ]
    if domain in ICON_URLS:
        urls.insert(0, ICON_URLS[domain])
    for url in urls:
        status, payload, content_type = fetch(url)
        if status != 200 or len(payload) < 200:
            continue
        ext = image_extension(payload, content_type)
        if not ext:
            continue
        return payload, ext
    return None


def process_company(company: dict) -> dict:
    slug = company["slug"]
    if slug in REVIEWED:
        mark = REVIEWED[slug]
        if mark is None:
            return {"slug": slug, "domain": None, "file": None}
        path = LOGO_DIR / f"{slug}.png"
        if not path.is_file():
            raise FileNotFoundError(f"Restore reviewed logo {path} from {mark['source']}")
        return {"slug": slug, "domain": mark["domain"], "file": f"/logos/{path.name}"}

    name = company["name"]
    domain = resolve_domain(slug, name)
    if not domain or (slug not in DOMAIN_OVERRIDES and not domain_looks_related(name, domain)):
        return {"slug": slug, "domain": None, "file": None}
    logo = download_logo(domain)
    if not logo:
        return {"slug": slug, "domain": domain, "file": None}
    payload, ext = logo
    filename = f"{slug}.{ext}"
    (LOGO_DIR / filename).write_bytes(payload)
    return {"slug": slug, "domain": domain, "file": f"/logos/{filename}"}


def main() -> None:
    snapshot = json.loads(SNAPSHOT.read_text())
    companies = snapshot["companies"]
    LOGO_DIR.mkdir(parents=True, exist_ok=True)

    results: list[dict] = []
    # Keep concurrency modest so Clearbit and the favicon hosts stay reliable.
    with ThreadPoolExecutor(max_workers=8) as pool:
        futures = [pool.submit(process_company, company) for company in companies]
        done = 0
        for future in as_completed(futures):
            results.append(future.result())
            done += 1
            if done % 100 == 0 or done == len(companies):
                found = sum(1 for item in results if item["file"])
                print(f"resolved {done}/{len(companies)} · logos {found}", flush=True)

    manifest = {
        item["slug"]: {"domain": item["domain"], "src": item["file"]}
        for item in sorted(results, key=lambda row: row["slug"])
        if item["file"]
    }
    MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"wrote {len(manifest)} logos to {MANIFEST}")


if __name__ == "__main__":
    main()

import { firmDisplayName } from "@/lib/firm-name";
import { directoryPeriods, matchesChamber } from "@/lib/directory";
import { firmSlug, isOutsideFirmFiling } from "@/lib/firms";
import type { LobbyingMapData, MapCompany, MapFirm, MapLink } from "@/lib/lobbying-map-types";
import { networkFor, suggestedPairs } from "@/lib/lobbying-map-view";
import { matchesScope, snapshot } from "@/lib/snapshot";

// Compact labels are for the graph only. Preserve the filed name and directory slug.
const firmLabels: Record<string, string> = {
  "akin-gump-strauss-hauer-and-feld": "Akin Gump",
  "arnold-and-porter-kaye-scholer-llp": "Arnold & Porter",
  "brownstein-hyatt-farber-schreck-llp": "Brownstein",
  "cornerstone-government-affairs-inc": "Cornerstone",
  "diroma-eck-and-co-llp": "DiRoma Eck & Co.",
  "foresight-law-policy-pllc": "Foresight",
  "franklin-square-group-llc": "Franklin Square",
  "jake-perry-partners": "Jake Perry",
  "kountoupes-denham-carr-and-reid-llc": "Kountoupes Denham",
  "law-offices-of-kevin-g-curtin": "Kevin G. Curtin",
  "mehlman-consulting-inc": "Mehlman",
  "pillsbury-winthrop-shaw-pittman-llp": "Pillsbury",
  "porterfield-fettig-and-sears-llc": "Porterfield Fettig",
  "tarplin-downs-and-young-llc": "Tarplin Downs",
  "venture-government-strategies-llc-fka-hobart-hallaway-and-quayle-ventures-llc": "Venture",
};

const companyLabels: Record<string, string> = {
  "202-group-bluevoyant": "202 Group/BlueVoyant",
  "a16z-andreessen-horowitz": "a16z",
  "ai-for-all-llc-d-b-a-ai-owl": "AI for All (AI OWL)",
  "air-space-intelligence": "Air Space Intel.",
  "armada-systems": "Armada",
  "armaments-research": "Armaments Research",
  "available-infrastructure": "Available Infra.",
  "bria-artificial-intelligence": "Bria AI",
  "cloud-software": "Cloud Software",
  "cloud-software-group": "Cloud Software Group",
  "consensus-cloud-solutions": "Consensus Cloud",
  "digital-currency": "DCG",
  "fuentes-strategies-llc-o-b-o-green-hills-software": "Green Hills Software",
  "geodex-inc-dba-danti": "Danti",
  "hewlett-packard-enterprise": "HPE",
  "joint-opportunity-enlistment": "Joint Opportunity",
  "lightspeed": "Lightspeed",
  "meta-platforms": "Meta",
  "onsemi-on-semiconductor-corporation": "onsemi",
  "osmo-labs-pbc-fka-osmo-labs": "Osmo Labs",
  "polygraf-ai-aka-polygraf": "Polygraf AI",
  "red-hat": "Red Hat",
  "rego-payment-architectures": "REGO",
  "resilient-solutions-21-inc-rs21": "RS21",
  "sb-technology-inc-d-b-a-sandboxaq": "SandboxAQ",
  "sentinel-cyber-security": "Sentinel Cyber",
  "sk-americas-sk-hynix": "SK Americas / hynix",
  "unity-technologies-sf": "Unity",
  "wiz": "Wiz",
  "x-corp": "X (formerly Twitter)",
  "yahoo-inc-and-var-subs-affiliates": "Yahoo",
  "yurts-technologies-inc-d-b-a-legion-intelligence": "Legion Intelligence",
  "zestfinance-inc-dba-zest-ai": "Zest AI",
};

function firmLabel(slug: string, name: string) {
  const label = firmLabels[slug] ?? name
    .replace(/\s+(?:\(|dba\b).*/, "")
    .replace(/,?\s+(?:LLC|LLP|PLLC|PA|Inc|Incorporated|L\.L\.C|P\.A)\.?$/, "")
    .replace(/^The | (?:& )?(?:Government (?:Affairs|Relations)|Public (?:Affairs|Strategies)|Strategies and Solutions|Strategy Group)$/g, "")
    .replace(/ and /g, " & ");
  if (label.length <= 20) return label;
  return label.replace(/ (?:Strategies|Group|Advisors|Associates|Consulting|Partners|Solutions|International|& Company|& Associates|& Hollister|Cadwalader US)$/, "");
}

function companyLabel(slug: string, name: string) {
  const label = companyLabels[slug] ?? name.replace(/ Technologies$/, "");
  return label.length > 20
    ? label.replace(/ (?:Technology|Communications|Government|Partners|Data Centers)$/, "")
    : label;
}

type Pair = {
  firms: [string, string];
  clients: { company: string; count: number }[];
};

// Compare firms within a single client. Two firms may each have a shared client
// without ever reporting for that client in the same quarter as each other.
function markOverlaps(byCompany: Map<string, Map<string, MapLink>>) {
  const pairs = new Map<string, Pair>();
  for (const [company, links] of byCompany) {
    const rows = [...links.values()].sort((a, b) => a.firm.localeCompare(b.firm));
    const presence = rows.map((row) => row.reports.reduce((mask, report) => mask | (1 << report.quarter), 0));
    for (let i = 0; i < rows.length; i++) {
      for (let j = i + 1; j < rows.length; j++) {
        const common = presence[i] & presence[j];
        if (!common) continue;
        rows[i].shared |= common;
        rows[j].shared |= common;
        const key = rows[i].firm + "/" + rows[j].firm;
        const pair: Pair = pairs.get(key) ?? { firms: [rows[i].firm, rows[j].firm], clients: [] };
        const count = [1, 2, 4, 8].filter((bit) => common & bit).length;
        pair.clients.push({ company, count });
        pairs.set(key, pair);
      }
    }
  }
  return pairs;
}

function previewFor(pairs: Map<string, Pair>): LobbyingMapData["preview"] {
  const preferred = pairs.get("cornerstone-government-affairs-inc/mehlman-consulting-inc");
  const amd = preferred?.clients.find((client) => client.company === "amd");
  const scale = preferred?.clients.find((client) => client.company === "scale-ai");
  if (preferred && amd && scale) {
    return {
      firms: [preferred.firms[1], preferred.firms[0]],
      companies: [amd.company, scale.company],
      counts: [amd.count, scale.count],
    };
  }

  // If the featured overlap rolls out of the data, use two genuine shared
  // clients of the same pair with the most combined quarters of overlap.
  let preview: LobbyingMapData["preview"] = null;
  let best = 0;
  for (const { firms, clients } of pairs.values()) {
    if (clients.length < 2) continue;
    const [a, b] = clients.sort((x, y) => y.count - x.count || x.company.localeCompare(y.company));
    if (a.count + b.count <= best) continue;
    best = a.count + b.count;
    preview = { firms, companies: [a.company, b.company], counts: [a.count, b.count] };
  }
  return preview;
}

/** Build the four-quarter Tech map from AI disclosures listing the House or Senate. */
export function getLobbyingMap(period = snapshot.latestPeriodId): LobbyingMapData | null {
  const periods = directoryPeriods(period, "trailing4").map(({ id, label }) => ({ id, label }));
  if (periods.length !== 4) return null;

  const quarters = new Map(periods.map(({ id }, index) => [id, index]));
  const firms = new Map<string, MapFirm>();
  const companies = new Map<string, MapCompany>();
  const byCompany = new Map<string, Map<string, MapLink>>();
  for (const filing of snapshot.filings) {
    const quarter = quarters.get(filing.periodId);
    if (quarter === undefined || !filing.categories.includes("ai") ||
        !matchesScope(filing.orgType, "tech-company") || !matchesChamber(filing, "congress") ||
        !isOutsideFirmFiling(filing)) continue;

    const firm = firmSlug(filing.registrantName);
    const company = filing.companySlug;
    if (!firms.has(firm)) {
      const name = firmDisplayName(filing.registrantName);
      firms.set(firm, { slug: firm, name, shortName: firmLabel(firm, name) });
    }
    if (!companies.has(company)) {
      companies.set(company, {
        slug: company,
        name: filing.companyName,
        shortName: companyLabel(company, filing.companyName),
      });
    }

    const rows = byCompany.get(company) ?? new Map<string, MapLink>();
    const link: MapLink = rows.get(firm) ?? { firm, company, shared: 0, reports: [] };
    link.reports.push({
      quarter,
      url: filing.documentUrl,
      client: filing.clientName,
      posted: filing.posted?.slice(0, 10) ?? "",
    });
    rows.set(firm, link);
    byCompany.set(company, rows);
  }

  const pairs = markOverlaps(byCompany);
  const links = [...byCompany.values()].flatMap((rows) => [...rows.values()]);
  for (const link of links) {
    link.reports.sort((a, b) => b.quarter - a.quarter || b.posted.localeCompare(a.posted));
  }
  return {
    periods,
    firms: [...firms.values()],
    companies: [...companies.values()],
    links,
    preview: previewFor(pairs),
  };
}

/** Prefer a suggested comparison with multiple firms in the selected quarter. */
export function comparisonExample(map: LobbyingMapData): [MapCompany, MapCompany] | null {
  const quarter = map.periods.length - 1;
  const [pair] = suggestedPairs(networkFor(map))
    .sort((a, b) => b.at(quarter).length - a.at(quarter).length);
  return pair?.at(quarter).length ? [pair.left, pair.right] : null;
}

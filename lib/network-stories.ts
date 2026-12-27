import { filingBillSlugs } from "@/lib/filing-bills";
import { formatMoney } from "@/lib/format";
import type { LobbyingMapData, MapLink } from "@/lib/lobbying-map-types";
import { networkFor, presence } from "@/lib/lobbying-map-view";
import { networkEvidence } from "@/lib/network-evidence";
import { withQuery } from "@/lib/query";
import { snapshot } from "@/lib/snapshot";

const route = "/research/lobbying-map";
const filings = new Map(snapshot.filings.map((row) => [row.documentUrl, row]));
const jeffries = "jeffries-strategies-llc";
const mindset = "mindset-advocacy-llc";
const elevate = "elevate-government-affairs-llc";
const stewart = "stewart-strategies-and-solutions-llc";
const akin = "akin-gump-strauss-hauer-and-feld";
const fierce = "fierce-government-relations";
const sightline = "sightline-advocacy-llc";
const franklin = "franklin-square-group-llc";
const meta = "meta-platforms";

type Target = { label: string; href: string };
type Logo = Target & { slug: string };
type Diagram =
  | { layout: "person"; companies: [Logo, Logo, Logo, Logo]; labels: [Target] }
  | { layout: "bridge"; companies: [Logo, Logo, Logo]; labels: [Target, Target, Target, Target] }
  | { layout: "pairs"; companies: [Logo, Logo, Logo, Logo]; labels: [Target, Target] }
  | { layout: "bills"; companies: [Logo, Logo]; labels: [Target, Target, Target] };

export type NetworkStory = {
  category: "People" | "Firms" | "Bills";
  headline: string;
  copy: string;
  action: Target;
  diagram: Diagram;
  note: string;
  sources: { client: string; firm: string; urls: string[][] }[];
};

// Compare only clients of the same firm. Count a bill number once per pair
// across firms, but only after matching both filings in the same quarter.
function benchmarks(map: LobbyingMapData) {
  const pairs = new Map<string, { recurring: number; bills: Set<string> }>();
  const chipBills = new Set<string>();
  for (const firm of networkFor(map).nodes.values()) {
    if (firm.kind !== "firm" || firm.links.length < 2) continue;
    const clients = firm.links.map((link) => ({
      slug: link.company, quarters: presence(link),
      bills: link.reports.flatMap((r) => {
        const filing = filings.get(r.url);
        return filing ? filingBillSlugs(filing).map((slug) => ({ slug, quarter: r.quarter })) : [];
      }),
    }));
    for (const [i, a] of clients.entries()) {
      for (const b of clients.slice(i + 1)) {
        const overlap = a.quarters & b.quarters;
        if (!overlap) continue;
        const key = [a.slug, b.slug].sort().join("/");
        const stats = pairs.get(key) ?? { recurring: 0, bills: new Set<string>() };
        if (overlap === 15) stats.recurring++;
        for (const { slug, quarter } of a.bills) {
          if (!b.bills.some((bill) => bill.slug === slug && bill.quarter === quarter)) continue;
          stats.bills.add(slug);
          if (firm.slug === sightline && key === "oracle/tsmc") chipBills.add(slug);
        }
        pairs.set(key, stats);
      }
    }
  }
  const persistent = [...pairs.values()].filter((p) => p.recurring >= 2).length;
  const leads = [...pairs].every(([key, p]) => key === "oracle/tsmc" || p.bills.size < chipBills.size);
  return { total: pairs.size, persistent, chipBills, leads };
}

// These are editorial selections, never the raw leads from the quarterly scan.
// Recheck each story independently so amended filings can retire just that story.
export function networkStories(map: LobbyingMapData): NetworkStory[] {
  if (map.periods.map((p) => p.id).join("/") !== "2025-q4/2026-q1/2026-q2/2026-q3") return [];
  const period = map.periods[3].id;
  const stories: NetworkStory[] = [];
  const url = (params: Record<string, string>) => withQuery(route, { period, quarter: "all", ...params });
  const pair = (company: string, compare: string) => url({ company, compare });
  const firmUrl = (firm: string) => url({ firm, all: "1" });
  const companies = new Map(map.companies.map((c) => [c.slug, c.shortName]));
  const firms = new Map(map.firms.map((f) => [f.slug, f.name]));
  const logo = (slug: string, href = url({ company: slug })) => ({ slug, label: companies.get(slug)!, href });
  const firmNode = (slug: string, label: string) => ({ label, href: firmUrl(slug) });
  const roster = (slug: string) => map.links.filter((l) => l.company === slug && l.reports.length);
  const disjoint = (left: MapLink[], right: MapLink[]) => !left.some((l) => right.some((r) => l.firm === r.firm));
  const recurring = (firm: string, clients: string[]) => map.links.filter((l) =>
    l.firm === firm && clients.includes(l.company) && presence(l) === 0b1111);

  // Group by the filed name so multiple subsidiaries or reports remain individually accessible.
  function sources(links: MapLink[]) {
    return links.flatMap((link) => {
      const clients = new Set(link.reports.map((r) => r.client));
      return [...clients].map((client) => ({
        client, firm: firms.get(link.firm)!,
        urls: map.periods.map((_, i) => link.reports.filter((r) => r.client === client && r.quarter === i).map((r) => r.url)),
      }));
    });
  }

  const stats = benchmarks(map);
  const clients = ["google", "amazon", meta, "uber-technologies"];
  const work = recurring(jeffries, clients);
  const reports = work.flatMap((l) => l.reports);
  const verified = reports.every((report) => {
    const filing = filings.get(report.url);
    const names = networkEvidence(report.url)?.flatMap((row) => row.lobbyists);
    return filing?.amountKind === "income" && filing.amount === 45000 && names?.length &&
      names.every((person) => person.name === "Stewart Jeffries" && (person.id === null || person.id === 140031));
  });
  if (work.length === 4 && reports.length === 16 && verified) {
    const client = (slug: string) => logo(slug, url({ firm: jeffries, all: "1", detail: "company:" + slug }));
    const total = reports.reduce((sum, r) => sum + filings.get(r.url)!.amount!, 0);
    stories.push({
      category: "People",
      headline: "Four companies, one\u00a0name on 16 filings",
      copy: "Jeffries Strategies named only Stewart Jeffries on its reports for Google, Amazon, Meta and Uber. The firm reported $45,000 per client each quarter, totaling " + formatMoney(total) + " across all issues.",
      action: { label: "Explore Jeffries Strategies", href: firmUrl(jeffries) },
      diagram: {
        layout: "person", companies: [client("google"), client("amazon"), client(meta), client("uber-technologies")],
        labels: [firmNode(jeffries, "Stewart Jeffries")],
      },
      note: "The amounts represent firm income. We match lobbyists by federal ID when available and by name within the firm otherwise.",
      sources: sources(work),
    });
  }

  const amazon = ["amazon", meta];
  const microsoft = ["microsoft", meta];
  const bridge = [jeffries, mindset].flatMap((f) => recurring(f, amazon))
    .concat([elevate, stewart].flatMap((f) => recurring(f, microsoft)));
  if (bridge.length === 8 && disjoint(roster("amazon"), roster("microsoft"))) {
    stories.push({
      category: "Firms",
      headline: "Meta connects Amazon and Microsoft",
      copy: `Of ${stats.total} company pairs that shared a firm, only ${stats.persistent} shared at least two of the same firms all four quarters. Amazon and Microsoft each did so with Meta, yet shared none with each other.`,
      action: { label: "Explore Meta’s firms", href: url({ company: meta }) },
      diagram: {
        layout: "bridge", companies: [logo("amazon", pair("amazon", meta)), logo(meta), logo("microsoft", pair("microsoft", meta))],
        labels: [firmNode(jeffries, "Jeffries Strategies"), firmNode(elevate, "Elevate"),
          firmNode(mindset, "Mindset Advocacy"), firmNode(stewart, "Stewart Strategies and Solutions")],
      },
      note: "Amazon includes both Amazon.com Services and Amazon Web Services. Each match requires the same firm in the same quarter.",
      sources: sources(bridge),
    });
  }

  const openai = roster("openai");
  const anthropic = roster("anthropic");
  const matches = [...recurring(akin, ["openai", "microsoft"]), ...recurring(fierce, ["anthropic", "apple"])];
  if (openai.length === 4 && anthropic.length === 8 && disjoint(openai, anthropic) && matches.length === 4) {
    stories.push({
      category: "Firms",
      headline: "OpenAI and Anthropic had no firms in common",
      copy: "Four outside firms reported for OpenAI and eight for Anthropic. In every quarter, OpenAI shared Akin Gump with Microsoft and Anthropic shared Fierce with Apple.",
      action: { label: "Compare OpenAI and Anthropic", href: pair("openai", "anthropic") },
      diagram: {
        layout: "pairs", companies: [logo("openai"), logo("microsoft"), logo("anthropic"), logo("apple")],
        labels: [{ label: "Akin Gump", href: pair("openai", "microsoft") }, { label: "Fierce", href: pair("anthropic", "apple") }],
      },
      note: "This comparison covers the outside firms in these reports. Other lobbying work may fall outside the Network.",
      sources: sources([...openai, ...anthropic, ...matches.filter((l) => ["microsoft", "apple"].includes(l.company))]),
    });
  }

  const chip = recurring(sightline, ["oracle", "tsmc"]);
  const numbers = stats.chipBills;
  if (chip.length === 2 && stats.leads && numbers.size === 7 && numbers.has("hr5885") && numbers.has("s1705")) {
    stories.push({
      category: "Bills",
      headline: "Oracle and TSMC had the most bill numbers in common",
      copy: "Sightline Advocacy cited seven matching bill numbers for the two companies, including the GAIN AI Act and the Chip Security Act. House and Senate versions count separately.",
      action: { label: "Compare Oracle and TSMC", href: pair("oracle", "tsmc") },
      diagram: {
        layout: "bills", companies: [logo("oracle"), logo("tsmc")],
        labels: [firmNode(sightline, "Sightline Advocacy"), { label: "GAIN AI Act", href: "/bills/hr5885" },
          { label: "Chip Security Act", href: "/bills/s1705" }],
      },
      note: "We matched bill numbers across the full reports for Oracle America and TSMC Arizona at the same firm in the same quarter.",
      sources: sources(chip),
    });
  }

  const franklinLinks = map.links.filter((l) => l.firm === franklin);
  const filingsAtFirm = franklinLinks.flatMap((l) => l.reports.map((r) => ({
    client: l.company, rows: networkEvidence(r.url),
  })));
  const ids = filingsAtFirm.map(({ rows }) => new Set(rows?.flatMap((row) => row.lobbyists.map((p) => p.id)).filter((id) => id != null)));
  const shared = [...(ids[0] ?? [])].filter((id) => ids.every((set) => set.has(id)));
  const platforms = recurring(franklin, ["reddit", "roblox"]);
  if (platforms.length === 2 && platforms.every((l) => l.reports.length === 4) &&
      franklinLinks.length === 13 && filingsAtFirm.length === 43 && shared.length === 6 &&
      filingsAtFirm.every(({ client, rows }) => rows?.some((row) => /take it down act/i.test(row.description)) ===
        ["reddit", "roblox"].includes(client))) {
    stories.push({
      category: "Bills",
      headline: "Reddit and Roblox shared six lobbyists",
      copy: "Those six names appeared on all 43 Franklin Square reports. Of the firm’s 13 clients here, only Reddit and Roblox had filings citing the TAKE IT DOWN Act. Both did every quarter.",
      action: { label: "Compare Reddit and Roblox", href: pair("reddit", "roblox") },
      diagram: {
        layout: "bills", companies: [logo("reddit"), logo("roblox")],
        labels: [firmNode(franklin, "Franklin Square"), { label: "Senate · S. 146", href: "/bills/s146" },
          { label: "House · H.R. 633", href: "/bills/hr633" }],
      },
      note: "The first eight reports cover Reddit and Roblox. The remaining filings show where the same six lobbyists appeared for other clients.",
      sources: sources([...platforms, ...franklinLinks.filter((link) => !platforms.includes(link))]),
    });
  }
  return stories;
}

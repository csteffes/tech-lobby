import { filingBillSlugs } from "@/lib/filing-bills";
import { firmDisplayName } from "@/lib/firm-name";
import { formatMoney } from "@/lib/format";
import type { LobbyingMapData, MapLink } from "@/lib/lobbying-map-types";
import { networkFor, presence, type Network } from "@/lib/lobbying-map-view";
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
const mehlman = "mehlman-consulting-inc";
const joseph = "the-joseph-group-llc";
const tiber = "tiber-creek-group";
const crossroads = "crossroads-strategies-llc";
const accrete = "accrete-ai-government";

type Target = { label: string; href: string };
type Logo = Target & { slug: string };
type FirmCount = Target & { count: number };
type Diagram =
  | { layout: "roster"; companies: [Logo, Logo, Logo, Logo, Logo]; labels: [Target] }
  | { layout: "trio"; companies: [Logo, Logo, Logo]; labels: [Target] }
  | { layout: "cloud"; companies: [Logo, Logo, Logo]; labels: [FirmCount, FirmCount, FirmCount] }
  | {
      layout: "triple"; companies: [Logo, Logo, Logo]; labels: [Target, Target];
      /** One presence mask per company, in order, for the first firm, then the second. */
      quarters: [number, number, number, number, number, number];
    }
  | { layout: "bill"; companies: [Logo, Logo]; labels: [Target, Target] }
  | { layout: "person"; companies: [Logo, Logo, Logo, Logo]; labels: [Target] }
  | { layout: "bridge"; companies: [Logo, Logo, Logo]; labels: [Target, Target, Target, Target] }
  | { layout: "pairs"; companies: [Logo, Logo, Logo, Logo]; labels: [Target, Target] }
  | { layout: "bills"; companies: [Logo, Logo]; labels: [Target, Target, Target] };

export type NetworkStory = {
  slug: string;
  category: "People" | "Firms" | "Bills";
  headline: string;
  copy: string;
  detail: string[];
  action: Target;
  diagram: Diagram;
  note: string;
  sources: { client: string; firm: string; urls: string[][] }[];
};

export function congressActivities(url: string) {
  return networkEvidence(url)?.filter((row) =>
    row.ai && (row.entities.includes("House") || row.entities.includes("Senate"))) ?? [];
}

// Require an exact match of all IDs, including across issue areas in the same
// filing. Equal headcounts can otherwise mask substitutions between clients.
function sameMehlmanTeam(links: MapLink[]) {
  const reports = links.flatMap((l) => l.reports);
  if (links.length !== 5 || reports.length !== 20 || new Set(reports.map((r) => r.url)).size !== 20) return false;
  const base = reports.find((r) => r.quarter === 0)!;
  const ids = new Set(congressActivities(base.url).flatMap((row) => row.lobbyists.map((p) => p.id)));
  if (ids.has(null) || ids.size !== 23 || ids.has(155107)) return false;
  return reports.every(({ url, quarter }) => {
    const people = congressActivities(url).flatMap((row) => row.lobbyists);
    const current = new Set(people.map((p) => p.id));
    return current.size === (quarter === 3 ? 24 : 23) && [...ids].every((id) => current.has(id)) &&
      (quarter !== 3 || people.some((p) => p.id === 155107 && p.name === "Sean Brady"));
  });
}

// Each company has one link per firm. Check entire rosters, even if a firm
// reported for the two clients in different quarters.
function matchesOverlap(links: MapLink[], expectedFirm?: string) {
  const seen = new Set<string>();
  let overlap: string | undefined;
  for (const { firm } of links) {
    if (seen.has(firm)) {
      if (overlap) return false;
      overlap = firm;
    }
    seen.add(firm);
  }
  return overlap === expectedFirm;
}

// Count each pair of firms once per quarter when it shares at least
// three clients. Each company has at most one link to a given firm.
function tripleCount(graph: Network) {
  const counts = new Map<string, number>();
  for (const company of graph.nodes.values()) {
    if (company.kind !== "company") continue;
    for (const [i, a] of company.links.entries()) {
      for (const b of company.links.slice(i + 1)) {
        const mask = presence(a) & presence(b);
        const pair = [a.firm, b.firm].sort().join("/");
        for (const [q, period] of graph.data.periods.entries()) {
          if (!(mask & (1 << q))) continue;
          const key = pair + "/" + period.id;
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
      }
    }
  }
  return [...counts.values()].filter((count) => count >= 3).length;
}

function cites(url: string, slug: string) {
  const filing = filings.get(url);
  return filing && filingBillSlugs(filing).includes(slug);
}

// Compare only clients of the same firm. Count a bill number once per pair
// across firms, but only after matching both filings in the same quarter.
function benchmarks(graph: Network) {
  const pairs = new Map<string, { recurring: number; bills: Set<string> }>();
  const chipBills = new Set<string>();
  for (const firm of graph.nodes.values()) {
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
  const graph = networkFor(map);
  const url = (params: Record<string, string>) => withQuery(route, { period, quarter: "all", ...params });
  const pair = (company: string, compare: string) => url({ company, compare });
  const firmUrl = (firm: string) => url({ firm, all: "1" });
  const logo = (slug: string, href = url({ company: slug })) => ({ slug, label: graph.nodes.get("company:" + slug)!.shortName, href });
  const client = (firm: string, slug: string) => logo(slug, url({ firm, all: "1", detail: "company:" + slug }));
  const firmNode = (slug: string, label: string) => ({ label, href: firmUrl(slug) });
  const roster = (slug: string) => graph.nodes.get("company:" + slug)?.links.filter((l) => l.reports.length) ?? [];
  const annual = (link: MapLink) => presence(link) === 0b1111;
  const recurring = (firm: string, clients: string[]) => clients.flatMap((slug) =>
    roster(slug).filter((l) => l.firm === firm && annual(l)));

  // Group by the filed names and keep supporting comparisons from duplicating
  // primary disclosures. A subsidiary can have multiple filings in one quarter.
  function sources(links: MapLink[]) {
    const seen = new Set<string>();
    const groups = new Map<string, NetworkStory["sources"][number]>();
    for (const link of links) {
      for (const { url, client, quarter } of link.reports) {
        if (seen.has(url)) continue;
        seen.add(url);
        const registrant = filings.get(url)?.registrantName;
        const firm = registrant ? firmDisplayName(registrant) : graph.nodes.get("firm:" + link.firm)!.name;
        const key = JSON.stringify([client, registrant ?? link.firm]);
        const row = groups.get(key) ?? { client, firm, urls: map.periods.map((): string[] => []) };
        row.urls[quarter].push(url);
        groups.set(key, row);
      }
    }
    return [...groups.values()];
  }

  const team = recurring(mehlman, ["amd", meta, "palo-alto-networks", "scale-ai", "zoom"]);
  if (sameMehlmanTeam(team)) {
    stories.push({
      slug: "mehlman-shared-lobbyists",
      category: "People",
      headline: "Five tech companies. The same 24 lobbyists.",
      copy: "Mehlman Consulting listed the same 23 lobbyists for AMD, Meta, Palo Alto Networks, Scale AI and Zoom for three quarters. In Q3 2026, all five lists added Sean Brady.",
      detail: [
        "The match runs through 20 reports. From Q4 2025 through Q2 2026, the same 23 federal lobbyist IDs appeared for every client. In Q3, each list kept all 23 and added Brady, ID 155107.",
        "The Q3 reports describe different work. Mehlman listed the Chip Security Act for AMD, video privacy for Zoom and government use of AI for Scale AI.",
      ],
      action: { label: "Explore Mehlman Consulting", href: firmUrl(mehlman) },
      diagram: {
        layout: "roster",
        companies: [client(mehlman, "amd"), client(mehlman, meta), client(mehlman, "palo-alto-networks"),
          client(mehlman, "scale-ai"), client(mehlman, "zoom")],
        labels: [firmNode(mehlman, "Mehlman · 24 lobbyists")],
      },
      note: "We counted each federal ID once per report, even when a lobbyist appeared under several AI issues listing the House or Senate.",
      sources: sources(team),
    });
  }

  const trio = recurring(joseph, ["y-combinator", "x-corp", "duckduckgo"]);
  if (trio.length === 3 && trio.every((link) => link.reports.length === 4 && link.reports.every((r) => {
    const filing = filings.get(r.url);
    const people = congressActivities(r.url).flatMap((row) => row.lobbyists);
    return filing?.amountKind === "income" && filing.amount === (link.company === "y-combinator" ? 45000 : 30000) &&
      people.length && people.every((p) => p.name === "Kevin Joseph" && p.id === null &&
        p.covered === "House Energy and Commerce Committee 1987-1989 Senate Commerce Committee 1990-1999");
  }))) {
    stories.push({
      slug: "kevin-joseph-three-clients",
      category: "People",
      headline: "One lobbyist represents Y\u00a0Combinator, X and DuckDuckGo",
      copy: "Kevin Joseph was the only lobbyist named on the AI entries in all 12 reports. The Joseph Group reported $420,000 in income across all issues for the three clients.",
      detail: [
        "Each quarter, the firm reported $45,000 from Y Combinator and $30,000 apiece from X and DuckDuckGo. That adds up to $105,000 a quarter for four quarters.",
        "The name match has a second clue. All 12 reports list the same past roles for Joseph on the House Energy and Commerce Committee (1987–89) and the Senate Commerce Committee (1990–99).",
        "Alongside AI, Joseph listed capital formation for Y Combinator, election interference and content moderation for X, and competition among internet platforms for DuckDuckGo.",
      ],
      action: { label: "Explore The Joseph Group", href: firmUrl(joseph) },
      diagram: {
        layout: "trio", companies: [client(joseph, "y-combinator"), { ...client(joseph, "x-corp"), label: "X" }, client(joseph, "duckduckgo")],
        labels: [firmNode(joseph, "Kevin Joseph")],
      },
      note: "The filings give no federal ID for Kevin Joseph. We matched his full name and past committee roles within The Joseph Group. The income covers all work reported by the firm for these clients.",
      sources: sources(trio),
    });
  }

  const [msft, oracle, google, amazonFirms] = ["microsoft", "oracle", "google", "amazon"].map(roster);
  const cloud = [...msft, ...oracle, ...google];
  const withAmazon = [...cloud, ...amazonFirms];
  if (msft.length === 17 && oracle.length === 7 && google.length === 6 && matchesOverlap(cloud) &&
      matchesOverlap(withAmazon, jeffries) && recurring(jeffries, ["google", "amazon"]).length === 2) {
    const count = (links: MapLink[]) => ({
      count: links.length, label: links.length + " firms", href: url({ company: links[0].company }),
    });
    stories.push({
      slug: "cloud-lobbying-firms",
      category: "Firms",
      headline: "Three cloud giants. Thirty lobbying firms. Zero overlap.",
      copy: "Microsoft had 17 outside firms, Oracle seven and Google six. Across four quarters of AI filings listing Congress, no firm reported for more than one of the three.",
      detail: [
        `Of the 30 firms, ${cloud.filter(annual).length} reported in every quarter. Microsoft accounted for ${msft.filter(annual).length} of those firms, Oracle for ${oracle.filter(annual).length} and Google for ${google.filter(annual).length}. The lists stay separate even when we compare firms across different quarters.`,
        "Adding Amazon brings just one shared firm into view. Jeffries Strategies reported for Google Client Services and Amazon.com Services in all four quarters.",
      ],
      action: { label: "Compare Microsoft and Oracle", href: pair("microsoft", "oracle") },
      diagram: {
        layout: "cloud", companies: [logo("microsoft"), logo("oracle"), logo("google")],
        labels: [count(msft), count(oracle), count(google)],
      },
      note: "Each firm counts once per company over the full year. Amazon’s reports follow the three main companies for comparison.",
      sources: sources(withAmazon),
    });
  }

  const three = [msft, roster("qualcomm"), roster("siemens-healthineers")];
  const connections = [akin, tiber].flatMap((firm) => three.flatMap((links) => links.filter((l) => l.firm === firm)));
  const sharedFirms = msft.filter((l) => three.every((links) => links.some((other) => other.firm === l.firm)));
  const quarters = [0b1111, 0b0100, 0b1111, 0b1111, 0b1111, 0b1111] as const;
  if (sharedFirms.length === 2 && connections.length === quarters.length &&
      connections.every((l, i) => presence(l) === quarters[i]) && tripleCount(graph) === 1) {
    stories.push({
      slug: "akin-gump-tiber-creek",
      category: "Firms",
      headline: "The two firms connecting Microsoft, Qualcomm and Siemens Healthineers",
      copy: "Tiber Creek Group reported for all three companies in every quarter. Akin Gump’s AI filings connected all three just once, in Q2 2026.",
      detail: [
        "Across the four quarters, we found just one instance of two firms reporting for at least three of the same clients in a single quarter. Qualcomm was the third connection in Q2. Microsoft and Siemens Healthineers appeared on both firms’ lists all year.",
        "In Q2, Akin Gump described tariffs for Qualcomm, AI in health care for Siemens Healthineers and the AI Fraud Accountability Act for Microsoft.",
      ],
      action: { label: "Compare Microsoft and Qualcomm", href: pair("microsoft", "qualcomm") },
      diagram: {
        layout: "triple", companies: [logo("microsoft"), logo("qualcomm"), logo("siemens-healthineers")],
        labels: [firmNode(akin, "Akin Gump"), firmNode(tiber, "Tiber Creek Group")],
        quarters: [...quarters],
      },
      note: "A gap means no qualifying congressional AI filing appears for that company and firm in that quarter. The firm may have reported other work.",
      sources: sources(connections),
    });
  }

  const sandbox = recurring(crossroads, [accrete, "broadcom"]);
  const defense = [...sandbox, ...recurring(crossroads, ["cohere", "shield-ai"])];
  const allEight = sandbox.length === 2 && sandbox.every((link) => link.reports.length === 4 && link.reports.every((r) => {
    const filing = filings.get(r.url);
    const issue = link.company === accrete ? "DEF" : "CPI";
    return filing?.amountKind === "income" && filing.amount === 50000 && cites(r.url, "s2750") &&
      congressActivities(r.url).some((row) => row.code === issue && row.billSlugs.includes("s2750") &&
        /sandbox act/i.test(row.description));
  }));
  const defenseBills = [["s2296", "hr3838"], [], ["hr8800", "s4784"], ["hr8800", "s4784"]];
  if (allEight && defense.length === 4 && defense.every((l) =>
    l.reports.every((r) => defenseBills[r.quarter].every((slug) => cites(r.url, slug))))) {
    stories.push({
      slug: "crossroads-sandbox-act",
      category: "Bills",
      headline: "Two companies, eight filings, one AI bill",
      copy: "Crossroads Strategies cited the SANDBOX Act (S. 2750) for both Accrete AI Government and Broadcom in all four quarters. The firm reported $400,000 in income across all issues in those eight filings.",
      detail: [
        "Crossroads listed the bill under defense for Accrete and under the computer industry for VMware on behalf of Broadcom. The firm reported $50,000 per client each quarter.",
        "Four defense bill numbers also connect Accrete, Broadcom, Cohere and Shield AI at Crossroads. All four clients’ full reports cite S. 2296 and H.R. 3838 in Q4 2025, then H.R. 8800 and S. 4784 in Q2 and Q3 2026.",
      ],
      action: { label: "Compare Accrete AI and Broadcom", href: pair(accrete, "broadcom") },
      diagram: {
        layout: "bill", companies: [logo(accrete), logo("broadcom")],
        labels: [firmNode(crossroads, "Crossroads Strategies"), { label: "SANDBOX Act", href: "/bills/s2750" }],
      },
      note: "The first eight reports support the SANDBOX Act and income figures. The remaining reports show the defense bill matches. A citation alone gives no position on a bill.",
      sources: sources(defense),
    });
  }

  const stats = benchmarks(graph);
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
    const total = reports.reduce((sum, r) => sum + filings.get(r.url)!.amount!, 0);
    stories.push({
      slug: "stewart-jeffries-four-clients",
      category: "People",
      headline: "Four companies, one\u00a0name on 16 filings",
      copy: "Jeffries Strategies named only Stewart Jeffries on its reports for Google, Amazon, Meta and Uber. The firm reported $45,000 per client each quarter, totaling " + formatMoney(total) + " across all issues.",
      detail: [
        "The firm reported $180,000 from each client over the year. The Google filings list Google Client Services and the Amazon filings list Amazon.com Services.",
        "Jeffries appears on several issue entries in a single report. For Google, those entries include how copyright law applies to generative AI and how to keep consumers safe. Each report contributes just once to the income total.",
      ],
      action: { label: "Explore Jeffries Strategies", href: firmUrl(jeffries) },
      diagram: {
        layout: "person", companies: [client(jeffries, "google"), client(jeffries, "amazon"),
          client(jeffries, meta), client(jeffries, "uber-technologies")],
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
  if (bridge.length === 8 && matchesOverlap([...amazonFirms, ...msft])) {
    stories.push({
      slug: "meta-amazon-microsoft",
      category: "Firms",
      headline: "Meta connects Amazon and Microsoft",
      copy: `Of ${stats.total} company pairs that shared a firm, only ${stats.persistent} shared at least two of the same firms all four quarters. Amazon and Microsoft each did so with Meta, yet shared none with each other.`,
      detail: [
        "Jeffries Strategies reported for Amazon.com Services and Meta. Mindset Advocacy did the same for Amazon Web Services and Meta. Both links held in every quarter.",
        "On the Microsoft side, Elevate Government Affairs and Stewart Strategies and Solutions each reported for Microsoft and Meta in every quarter. Neither firm appears on Amazon’s list.",
      ],
      action: { label: "Explore Meta’s firms", href: url({ company: meta }) },
      diagram: {
        layout: "bridge", companies: [logo("amazon", pair("amazon", meta)), logo(meta), logo("microsoft", pair("microsoft", meta))],
        labels: [firmNode(jeffries, "Jeffries Strategies"), firmNode(elevate, "Elevate"),
          firmNode(mindset, "Mindset Advocacy"), firmNode(stewart, "Stewart Strategies and Solutions")],
      },
      note: "Amazon includes both Amazon.com Services and Amazon Web Services. Each match requires the same firm in the same quarter.",
      sources: sources([...bridge, ...amazonFirms, ...msft]),
    });
  }

  const openai = roster("openai");
  const anthropic = roster("anthropic");
  const metaFirms = roster(meta);
  const labs = [...openai, ...anthropic, ...google, ...metaFirms];
  const matches = [...recurring(akin, ["openai", "microsoft"]), ...recurring(fierce, ["anthropic", "apple"])];
  if (openai.length === 4 && anthropic.length === 8 && google.length === 6 && metaFirms.length === 9 &&
      matchesOverlap(labs, jeffries) && recurring(jeffries, ["google", meta]).length === 2 && matches.length === 4) {
    stories.push({
      slug: "openai-anthropic-outside-firms",
      category: "Firms",
      headline: "OpenAI and Anthropic had no firms in common",
      copy: "Four outside firms reported for OpenAI and eight for Anthropic. In every quarter, OpenAI shared Akin Gump with Microsoft and Anthropic shared Fierce with Apple.",
      detail: [
        "Adding Google’s six firms and Meta’s nine brings the total to 26 distinct firms across four AI developers. Only Jeffries Strategies appears on two lists. It filed for Google and Meta in every quarter.",
        `How many of those firms filed every quarter? For OpenAI, ${openai.filter(annual).length} of four. For Anthropic, ${anthropic.filter(annual).length} of eight.`,
      ],
      action: { label: "Compare OpenAI and Anthropic", href: pair("openai", "anthropic") },
      diagram: {
        layout: "pairs", companies: [logo("openai"), logo("microsoft"), logo("anthropic"), logo("apple")],
        labels: [{ label: "Akin Gump", href: pair("openai", "microsoft") }, { label: "Fierce", href: pair("anthropic", "apple") }],
      },
      note: "This comparison covers the outside firms in these reports. Other lobbying work may fall outside the Network.",
      sources: sources([...labs, ...matches]),
    });
  }

  const chip = recurring(sightline, ["oracle", "tsmc"]);
  const numbers = stats.chipBills;
  if (chip.length === 2 && stats.leads && numbers.size === 7 &&
      ["hr5885", "s3150", "s1705", "hr3838", "s2296", "hr8800", "s4784"].every((slug) => numbers.has(slug))) {
    stories.push({
      slug: "oracle-tsmc-bill-numbers",
      category: "Bills",
      headline: "Oracle and TSMC had the most bill numbers in common",
      copy: "Sightline Advocacy cited seven matching bill numbers for the two companies, including the GAIN AI Act and the Chip Security Act. House and Senate versions count separately.",
      detail: [
        "Two of the matches were versions of the GAIN AI Act, H.R. 5885 and S. 3150. The companies also shared a Senate bill on chip security, S. 1705.",
        "Four more matches came from defense authorization bills. The fiscal 2026 bills were H.R. 3838 and S. 2296. For fiscal 2027 the numbers were H.R. 8800 and S. 4784.",
      ],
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
    client: l.company, rows: congressActivities(r.url),
  })));
  const ids = filingsAtFirm.map(({ rows }) => new Set(rows.flatMap((row) => row.lobbyists.map((p) => p.id))));
  const shared = [...(ids[0] ?? [])].filter((id) => ids.every((set) => set.has(id)));
  const platforms = recurring(franklin, ["reddit", "roblox"]);
  if (platforms.length === 2 && platforms.every((l) => l.reports.length === 4) &&
      franklinLinks.length === 13 && filingsAtFirm.length === 43 && shared.length === 6 &&
      ids.every((set) => !set.has(null)) &&
      filingsAtFirm.every(({ client, rows }, i) => {
        if (!["reddit", "roblox"].includes(client)) return !rows.some((row) => /take it down act/i.test(row.description));
        return ids[i].size === (client === "reddit" ? 6 : 8) &&
          rows.some((row) => /take it down act/i.test(row.description) && row.billSlugs.includes("s146") && row.billSlugs.includes("hr633"));
      })) {
    stories.push({
      slug: "reddit-roblox-franklin-square",
      category: "Bills",
      headline: "Reddit and Roblox shared six lobbyists",
      copy: "Those six names appeared on all 43 Franklin Square reports. Of the firm’s 13 clients here, only Reddit and Roblox had filings citing the TAKE IT DOWN Act. Both did every quarter.",
      detail: [
        "Franklin Square listed six lobbyists for Reddit and eight for Roblox every quarter. All six people on Reddit’s list also appeared on Roblox’s.",
        "The reports for both platforms named the Senate and House versions of the TAKE IT DOWN Act, S. 146 and H.R. 633. The other 11 clients shared the six lobbyists without citing the act in their congressional AI entries.",
      ],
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

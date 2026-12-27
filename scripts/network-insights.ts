import { mkdirSync, writeFileSync } from "node:fs";
import { getLobbyingMap } from "@/lib/lobbying-map";
import type { LobbyingMapData } from "@/lib/lobbying-map-types";
import { alphabetical, compareCompanies, networkFor, times, type Comparison } from "@/lib/lobbying-map-view";
import { getNetworkResearch } from "@/lib/network-research";
import { nameOnly, selectNetworkResearch } from "@/lib/network-research-view";
import { withQuery } from "@/lib/query";
import { snapshot } from "@/lib/snapshot";

// A small editorial watchlist. Sharing a general LD-2 issue code alone is a poor
// way to decide whether two companies compete in the same market.
const peers = {
  "AI model developers": ["openai", "anthropic", "google", "meta-platforms"],
  "Cloud providers": ["amazon", "microsoft", "google", "oracle"],
  "Chip designers": ["amd", "nvidia", "qualcomm", "intel", "broadcom"],
  "Wireless carriers": ["at-t", "verizon", "t-mobile"],
};

function* comparisons(data: LobbyingMapData) {
  const graph = networkFor(data);
  const clients = [...graph.nodes.values()].filter((n) => n.kind === "company").sort(alphabetical);
  for (const [i, a] of clients.entries()) {
    for (const b of clients.slice(i + 1)) yield compareCompanies(graph, a, b);
  }
}

function key({ left, right }: Comparison, firm: string) {
  return [left.slug, right.slug].sort().join("/") + "/" + firm;
}

type Lead = { score: number; tie?: number; text: string };
function section(title: string, context: string, leads: Lead[]) {
  const best = leads.sort((a, b) => b.score - a.score || (b.tie ?? 0) - (a.tie ?? 0)
    || a.text.localeCompare(b.text, "en")).slice(0, 4);
  return [`## ${title} (${leads.length})`, "", context, "",
    ...best.map((lead) => "- " + lead.text)].join("\n");
}

/** Prior windows let us apply the same filters and client grouping back to the
 * first tracked quarter, including reports outside this four-quarter window. */
export function networkInsights(data: LobbyingMapData, prior: LobbyingMapData[]) {
  const research = getNetworkResearch(data);
  const period = data.periods[3].id;
  const seen = new Set<string>();
  for (const earlier of prior) {
    for (const pair of comparisons(earlier)) {
      for (const { node } of pair.common) seen.add(key(pair, node.slug));
    }
  }

  const url = (params: Record<string, string>) =>
    withQuery("https://lobbied.org/research/lobbying-map", { period, quarter: "all", ...params });
  const source = (name: string, report: { url: string; quarter: number }) =>
    `[${name} · ${data.periods[report.quarter].label}](${report.url})`;
  const unusual: Lead[] = [], persistent: Lead[] = [], recent: Lead[] = [];
  const bills: Lead[] = [], concentrated: Lead[] = [], separate: Lead[] = [];
  let overlapping = 0, multiFirm = 0;
  for (const pair of comparisons(data)) {
    const { left, right, common } = pair;
    const names = left.shortName + " and " + right.shortName;
    const params = { company: left.slug, compare: right.slug };
    const compare = `[${names}](${url(params)})`;
    const peer = Object.entries(peers).find(([, group]) => group.includes(left.slug) && group.includes(right.slug));
    if (!common.length) {
      // A firm working in different quarters still counts as a common registrant here.
      if (!peer || left.links.some((l) => right.links.some((r) => r.firm === l.firm))) continue;
      const counts = [left, right].map((n) => n.links.length);
      const samples = [left, right].map((n) => source(n.shortName, n.links[0].reports[0]));
      separate.push({ score: Math.min(...counts),
        text: `${compare} · ${peer[0]} · ${counts.join(" and ")} distinct firms respectively. ${samples.join(" · ")}` });
      continue;
    }
    overlapping++;
    const smaller = Math.min(left.links.length, right.links.length);
    if (smaller >= 2) multiFirm++;
    const examples = (match: Comparison["common"][number]) => {
      const quarter = times(match.mask).at(-1)!;
      return match.links.map((link, i) =>
        source(i ? right.shortName : left.shortName, link.reports.find((r) => r.quarter === quarter)!)).join(" · ");
    };
    if (common.length >= 2) {
      const firms = common.map((m) => m.node.shortName).join(", ");
      const union = new Set([...left.links, ...right.links].map((link) => link.firm));
      unusual.push({ score: common.length / union.size,
        text: `${compare} · ${common.length} shared (${firms}) out of ${left.links.length} and ${right.links.length} firms. ${examples(common[0])}` });
    }
    const all = common.filter((m) => m.mask === 15);
    if (all.length >= 2) {
      persistent.push({ score: all.length,
        text: `${compare} · ${all.map((m) => m.node.shortName).join(", ")}. ${examples(all[0])}` });
    }
    for (const match of common) {
      const { node } = match;
      if (match.mask === 8 && !seen.has(key(pair, node.slug))) {
        recent.push({ score: peer ? 1 : 0, tie: common.length,
          text: `[${names}](${url({ ...params, quarter: period, detail: node.id })}) · ${node.shortName}. ${examples(match)}` });
      }
      const view = selectNetworkResearch({ data, research, quarter: -1, firm: node.slug, companies: [left.slug, right.slug] });
      if (!view.bills.length) continue;
      const labels = view.bills.map((b) => research.bills[b.index].label);
      const refs = view.bills[0].refs;
      const samples = [left, right].map((n) => source(n.shortName,
        refs.find((ref) => ref.company === n.slug && ref.report.quarter === refs[0].report.quarter)!.report));
      bills.push({ score: labels.length,
        text: `${compare} · ${node.shortName} · ${labels.length} matching bill ${labels.length === 1 ? "number" : "numbers"} (${labels.join(", ")}). ${samples.join(" · ")}` });
    }
  }

  for (const firm of data.firms) {
    const view = selectNetworkResearch({ data, research, quarter: -1, firm: firm.slug, companies: [] });
    for (const match of view.people) {
      const refs = match.refs.filter((ref) => ref.row[0]?.length === 1);
      const clients = new Map(refs.toReversed().map((ref) => [ref.company, ref.report]));
      if (clients.size < 2) continue;
      const samples = [...clients].slice(0, 4).map(([slug, r]) => source(view.clients.get(slug)!, r));
      const caution = nameOnly({ ...match, refs }) ? " Check name-only matches." : "";
      const person = research.people[match.index].name;
      concentrated.push({ score: clients.size, tie: refs.length,
        text: `[${person} at ${firm.shortName}](${url({ firm: firm.slug, all: "1" })}) · ${clients.size} clients, ${refs.length} reports.${caution} ${samples.join(" · ")}` });
    }
  }

  const reports = research.reports.flat();
  const missing = reports.filter(([people]) => people === null).length;
  const start = prior[0]?.periods[0] ?? data.periods[0];
  return [
    `# Network leads for editorial review · ${data.periods[0].label} – ${data.periods[3].label}`,
    `${reports.length} AI-related reports listing Congress · ${data.companies.length} tech and venture clients · ${data.firms.length} outside firms.`,
    "Each section shows up to four candidates. Links sample original reports. Verify the full set before using a lead. Shared firms and bill numbers alone cannot establish coordination or a position.",
    ...(missing ? [`**Incomplete activity evidence for ${missing} reports. Refresh bill references and network evidence, then rerun before review.**`] : []),
    section("Unusual overlap", `${unusual.length} of ${multiFirm} overlapping pairs with at least two firms each shared multiple firms. Ranked by same-quarter matches divided by distinct firms across both clients.`, unusual),
    section("First observed together", `First same-quarter match at this firm in ${data.periods[3].label}, looking back to ${start.label}. Watchlist peers appear first, then pairs sharing more firms. Contract dates are unknown.`, recent),
    section("Persistent overlap", `Pairs sharing at least two of the same firms every quarter, out of ${overlapping} pairs with any same-quarter match.`, persistent),
    section("Shared legislation", "Same quarter and firm per bill number, anywhere on the reports. Companion bills count separately. Samples document the first listed match.", bills),
    section("Concentrated representation", "Only lobbyist named on AI activities listing Congress in each counted report. Check other activities and names against the full reports.", concentrated),
    section("Separate networks", "Watchlist peers with no common firm anywhere in this window, ranked by the smaller firm count. Each source illustrates one relationship.", separate),
  ].join("\n\n") + "\n";
}

if (require.main === module) {
  const data = getLobbyingMap();
  const prior = snapshot.periods.slice(3, -1).map(({ id }) => getLobbyingMap(id)!);
  const path = ".cache/network-insights.md";
  mkdirSync(".cache", { recursive: true });
  writeFileSync(path, data ? networkInsights(data, prior) : "Four quarters are required to identify network leads.\n");
  console.log("Network shortlist for editorial review written to " + path);
}

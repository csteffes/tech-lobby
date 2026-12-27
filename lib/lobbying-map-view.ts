import { compareCompanyPriority, priorityCompanies } from "./company-priority";
import type { LobbyingMapData, MapFirm, MapLink } from "./lobbying-map-types";

export type Entity = MapFirm & { kind: "firm" | "company"; id: string; links: MapLink[] };
export type Network = ReturnType<typeof networkFor>;
export type Ranking = ReturnType<typeof rankNetwork>;

export function networkFor(data: LobbyingMapData) {
  const nodes = new Map<string, Entity>();
  for (const kind of ["firm", "company"] as const) {
    for (const item of kind === "firm" ? data.firms : data.companies) {
      const id = `${kind}:${item.slug}`;
      nodes.set(id, { ...item, kind, id, links: [] });
    }
  }
  for (const link of data.links) {
    nodes.get("firm:" + link.firm)!.links.push(link);
    nodes.get("company:" + link.company)!.links.push(link);
  }
  function other(node: Entity, link: MapLink) {
    return nodes.get(node.kind === "firm" ? "company:" + link.company : "firm:" + link.firm)!;
  }
  return { nodes, other, data };
}

export function rankNetwork({ nodes, data }: Network, quarter: number) {
  const mask = quarter === -1 ? 15 : 1 << quarter;
  const shared = (link: MapLink) => Boolean(link.shared & mask);
  const reported = (link: MapLink) => quarter === -1 || link.reports.some((r) => r.quarter === quarter);
  const counts = new Map<string, number>();
  for (const node of nodes.values()) counts.set(node.id, node.links.filter(shared).length);
  const count = (node: Entity) => counts.get(node.id)!;
  const ordered = [...nodes.values()].sort((a, b) => count(b) - count(a) || a.name.localeCompare(b.name, "en"));
  const firms = ordered.filter((node) => node.kind === "firm" && count(node));
  const clients = ordered.filter((node) => node.kind === "company" && count(node));
  const leaders = firms.filter((node) => count(node) === count(firms[0]));
  return { count, shared, reported, ordered, firms, clients, leaders, links: data.links.filter(shared) };
}

export const pageSize = 10;
export const maskFor = (quarter: number) => quarter < 0 ? 15 : 1 << quarter;
export const presence = (link: MapLink) => link.reports.reduce((bits, r) => bits | (1 << r.quarter), 0);
export const times = (bits: number) => [0, 1, 2, 3].filter((q) => bits & (1 << q));
export const alphabetical = (a: Entity, b: Entity) => a.shortName.localeCompare(b.shortName, "en");

export function featuredNetworkCompanies(graph: Network, ranking: Ranking) {
  return priorityCompanies.flatMap(({ slug, name }) => {
    const node = graph.nodes.get("company:" + slug);
    // One link per outside firm, even if it filed in multiple quarters.
    return node ? [{ node, name, firms: node.links.filter(ranking.reported).length }] : [];
  });
}

// Only for the unfiltered search menus. Leave the source ranking intact.
export function companySuggestions(a: Entity, b: Entity) {
  return compareCompanyPriority(a.kind === "company" ? a.slug : "", b.kind === "company" ? b.slug : "");
}

export type Comparison = ReturnType<typeof compareCompanies>;

// For a comparison, intersect *filings*, not shared-client flags. A firm
// representing two companies can be the only firm reporting for either.
export function compareCompanies(graph: Network, left: Entity, right: Entity) {
  const common = left.links.flatMap((a) => {
    const b = right.links.find((l) => l.firm === a.firm);
    if (!b || left === right) return [];
    const mask = presence(a) & presence(b);
    return mask ? [{ node: graph.other(left, a), mask, links: [a, b] }] : [];
  }).sort((a, b) => times(b.mask).length - times(a.mask).length || alphabetical(a.node, b.node));
  const at = (quarter: number) => common.filter(({ mask }) => mask & maskFor(quarter));
  return { left, right, common, at };
}

export function suggestedPairs(graph: Network) {
  const examples = [
    ["amazon", "intuit"], ["amazon", "meta-platforms"], ["microsoft", "meta-platforms"],
    ["amd", "scale-ai"], ["wiz", "workday"],
  ];
  const pairs: Comparison[] = [];
  function add(a: string, b: string) {
    if (pairs.some((pair) => [pair.left.slug, pair.right.slug].every((slug) => [a, b].includes(slug)))) return;
    const left = graph.nodes.get("company:" + a);
    const right = graph.nodes.get("company:" + b);
    if (!left || !right) return;
    const pair = compareCompanies(graph, left, right);
    if (pair.common.length) pairs.push(pair);
  }
  for (const [a, b] of examples) add(a, b);
  // Let examples roll forward with the snapshot when an overlap disappears.
  for (const firm of rankNetwork(graph, -1).firms) {
    if (pairs.length >= 5) break;
    for (const a of firm.links) {
      for (const b of firm.links) {
        if (a !== b && pairs.length < 5 && (presence(a) & presence(b))) add(a.company, b.company);
      }
    }
  }
  return pairs;
}

export function mapView(graph: Network, hub: Entity, quarter: number, page: number, showAll = false) {
  const mask = maskFor(quarter);
  const entries = hub.links.filter((l) => presence(l) & mask).map((link) => {
    const node = graph.other(hub, link);
    const peers = hub.kind === "firm" ? node.links
      .filter((l) => l !== link && (presence(l) & presence(link) & mask))
      .map((l) => graph.other(node, l)).sort(alphabetical) : [];
    return {
      node, link, peers, shared: Boolean(link.shared & mask),
      wasShared: quarter > 0 && Boolean(link.shared & maskFor(quarter - 1)),
    };
  }).sort((a, b) => alphabetical(a.node, b.node));
  const shared = entries.filter((e) => e.shared);
  const sole = entries.filter((e) => !e.shared);
  // Keep newly sole filings in context as a client falls out of the ranking.
  const includeSole = !shared.length || showAll || hub.kind === "company";
  const visible = [...shared, ...sole.filter((e) => includeSole || e.wasShared)];
  const pages = Math.max(1, Math.ceil(visible.length / pageSize));
  const current = Math.min(pages, Math.max(1, Math.trunc(page) || 1));
  const start = (current - 1) * pageSize;
  return { entries, shared, sole, visible, pages, current, start, edges: visible.slice(start, start + pageSize) };
}

export type View = ReturnType<typeof mapView>;

export function networkChanges(graph: Network, quarter: number) {
  const before = rankNetwork(graph, quarter - 1);
  const now = rankNetwork(graph, quarter);
  const gained = now.links.filter((link) => !before.shared(link));
  const lost = before.links.filter((link) => !now.shared(link));
  function difference(a: Entity[], b: Entity[]) {
    return a.filter((e) => !b.includes(e)).sort(alphabetical);
  }
  return {
    before, now, gained, lost,
    joined: difference(now.firms, before.firms), departed: difference(before.firms, now.firms),
    added: difference(now.clients, before.clients), dropped: difference(before.clients, now.clients),
  };
}

export function profileUrl(node: Entity, period: string, all: boolean) {
  const params = new URLSearchParams({
    scope: "tech-company", chamber: "congress", period, window: all ? "trailing4" : "quarter",
  });
  if (node.kind === "company") params.set("tab", "relationships");
  return `/${node.kind === "firm" ? "firms" : "companies"}/${node.slug}?${params}`;
}

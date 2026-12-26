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

// Editorial positions keep the two clusters and their bridge legible throughout playback.
// Use the layout only while it still represents the leading firms and the homepage example.
const featured = [
  "firm:mehlman-consulting-inc", "firm:akin-gump-strauss-hauer-and-feld", "firm:invariant-llc",
  "firm:venture-government-strategies-llc-fka-hobart-hallaway-and-quayle-ventures-llc",
  "firm:cornerstone-government-affairs-inc", "firm:franklin-square-group-llc",
  "company:amd", "company:microsoft", "company:armada-systems",
  "company:scale-ai", "company:dropbox", "company:salesforce",
];

export function overviewNodes(graph: Network) {
  const { nodes, data, other } = graph;
  const { firms, clients, count } = rankNetwork(graph, -1);
  const example = data.preview;
  const priority = new Set([
    ...firms.slice(0, 3).map((firm) => firm.id),
    ...(example?.firms.map((slug) => "firm:" + slug) ?? []),
    ...(example?.companies.map((slug) => "company:" + slug) ?? []),
  ]);
  if ([...priority].every((id) => featured.includes(id)) && featured.every((id) => {
    const node = nodes.get(id);
    return node && node.links.filter((link) => link.shared && featured.includes(other(node, link).id)).length >= 2;
  })) return featured.map((id) => nodes.get(id)!);

  // For a different reporting window, seed with the example, then connect the
  // leaders through the clients they have in common. Never reuse stale edges.
  const chosen = new Set([...priority].map((id) => nodes.get(id)!));
  const neighbors = (node: Entity) => node.links.filter((link) => link.shared).map((link) => other(node, link));
  const visible = (node: Entity) => neighbors(node).filter((n) => chosen.has(n)).length;
  function addBest(pool: Entity[]) {
    const candidate = pool.filter((n) => !chosen.has(n))
      .sort((a, b) => visible(b) - visible(a) || count(b) - count(a))[0];
    if (candidate) chosen.add(candidate);
  }
  for (const node of [...chosen]) {
    if (!visible(node)) addBest(neighbors(node));
  }
  for (const pool of [firms, clients]) {
    const limit = Math.min(6, pool.length);
    for (let i = pool.filter((n) => chosen.has(n)).length; i < limit; i++) addBest(pool.filter(visible));
  }
  const selected = [...chosen];
  return [...selected.filter((n) => n.kind === "firm"), ...selected.filter((n) => n.kind === "company")];
}

export const pageSize = 8;
export function mapView(graph: Network, sample: Entity[], selected: Entity | undefined, page: number) {
  const focused = !!selected && (page > 0 || !sample.includes(selected));
  let nodes = sample;
  if (focused) {
    const neighbors = [...selected.links].sort((a, b) => Number(!!b.shared) - Number(!!a.shared)
      || graph.other(selected, a).name.localeCompare(graph.other(selected, b).name, "en"));
    const start = Math.max(0, page - 1) * pageSize;
    nodes = [selected, ...neighbors.slice(start, start + pageSize).map((link) => graph.other(selected, link))];
  }
  const ids = new Set(nodes.map((node) => node.id));
  const edges = graph.data.links.filter((link) => (focused || link.shared)
    && ids.has("firm:" + link.firm) && ids.has("company:" + link.company));
  return { focused, nodes, edges };
}

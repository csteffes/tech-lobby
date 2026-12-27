import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getLobbyingMap } from "../lib/lobbying-map";
import { companySuggestions, compareCompanies, featuredNetworkCompanies, mapView, networkChanges, networkFor, rankNetwork, suggestedPairs } from "../lib/lobbying-map-view";
import { snapshot } from "../lib/snapshot";

const data = getLobbyingMap("2026-q3")!;
const graph = networkFor(data);
const firm = (slug: string) => graph.nodes.get("firm:" + slug)!;
const company = (slug: string) => graph.nodes.get("company:" + slug)!;

describe("exploring The Lobbying Network", () => {
  it("counts distinct reporting firms for shortcuts without changing shared-client ranks or the default hub", () => {
    const slugs = ["nvidia", "openai", "anthropic"];
    for (const { id } of snapshot.periods.slice(3)) {
      const window = getLobbyingMap(id)!;
      const network = networkFor(window);
      for (const q of [-1, 0, 1, 2, 3]) {
        const ranking = rankNetwork(network, q);
        const before = [...ranking.ordered];
        const firms = [...ranking.firms];
        const leaders = [...ranking.leaders];
        const featured = featuredNetworkCompanies(network, ranking);
        const available = slugs.filter(slug => network.nodes.has("company:" + slug));
        assert.deepEqual(featured.map(item => item.node.slug), available);
        for (const item of featured) {
          const reports = window.links.filter(link => link.company === item.node.slug &&
            link.reports.some(r => q < 0 || q === r.quarter));
          assert.equal(item.firms, new Set(reports.map(r => r.firm)).size);
          assert.equal(item.firms, mapView(network, item.node, q, 1).entries.length);
        }
        const suggestions = [...ranking.ordered].sort(companySuggestions);
        assert.deepEqual(suggestions.slice(0, available.length).map(node => node.slug), available);
        assert.deepEqual(ranking.ordered, before);
        assert.deepEqual(ranking.firms, firms);
        assert.deepEqual(ranking.leaders, leaders);
      }
    }
  });

  it("shows the complete leading firm's shared roster in every quarter and four-quarter view", () => {
    const results = [-1, 0, 1, 2, 3].map((q) => {
      const rank = rankNetwork(graph, q);
      for (const node of rank.firms) {
        const view = mapView(graph, node, q, 1);
        for (const link of node.links.filter(rank.shared)) {
          const entry = view.edges.find((item) => item.link === link);
          assert.ok(entry && entry.shared && entry.peers.length);
          for (const peer of entry.peers) {
            const other = peer.links.find((l) => l.company === link.company)!;
            assert.ok(link.reports.some((r) => (q < 0 || r.quarter === q) && other.reports.some((p) => p.quarter === r.quarter)));
          }
        }
      }
      return [rank.clients.length, rank.firms.length, ...rank.leaders.map((node) => node.shortName).sort()];
    });
    assert.deepEqual(results, [
      [70, 136, "Mehlman"], [54, 105, "Mehlman"], [56, 111, "Invariant", "Mehlman"],
      [61, 116, "Invariant", "Mehlman"], [60, 116, "Invariant", "Mehlman"],
    ]);
  });

  it("filters before pagination, clamps old links and reaches every matching filing from either side", () => {
    for (const q of [-1, 0, 1, 2, 3]) {
      const ranking = rankNetwork(graph, q);
      for (const entity of graph.nodes.values()) {
        const last = mapView(graph, entity, q, 99, true);
        const links = [];
        for (let p = 1; p <= last.pages; p++) {
          const page = mapView(graph, entity, q, p, true);
          links.push(...page.edges.map((e) => e.link));
        }
        assert.deepEqual(new Set(links), new Set(entity.links.filter(ranking.reported)));
        assert.equal(links.length, new Set(links).size);
        assert.equal(Boolean(last.edges.length), Boolean(links.length));
      }
    }
    const brownstein = mapView(graph, firm("brownstein-hyatt-farber-schreck-llp"), 3, 2, true);
    assert.equal(brownstein.current, 1);
    assert.equal(brownstein.edges.length, 6);
    assert.equal(mapView(graph, firm("invariant-llc"), 3, 3, true).current, 2);
  });

  it("retains visible sole reports after a lost overlap and distinguishes an absent filing", () => {
    const mehlman = firm("mehlman-consulting-inc");
    const scale = company("scale-ai");
    const current = mapView(graph, mehlman, 3, 1);
    assert.equal(current.shared.length, 8);
    assert.equal(current.entries.length, 12);
    const replacement = current.edges.find((e) => e.node === scale)!;
    assert.ok(replacement.wasShared && replacement.shared);
    assert.deepEqual(replacement.peers.map(p => p.slug), ["the-vm-group"]);
    const waymo = company("waymo");
    const remaining = mapView(graph, firm("monument-advocacy"), 3, 1).edges.find(e => e.node === waymo)!;
    assert.ok(remaining.wasShared && !remaining.shared);
    assert.equal(remaining.peers.length, 0);
    assert.equal(mapView(graph, waymo, 3, 1).edges[0].node, firm("monument-advocacy"));
    assert.equal(mapView(graph, scale, 3, 1).edges.length, 2);
    assert.equal(mapView(graph, scale, 2, 1).edges.length, 2);
    assert.equal(mapView(graph, firm("cornerstone-government-affairs-inc"), 3, 1, true).entries.some((e) => e.node === scale), false);
  });

  it("compares two arbitrary companies by firm and quarter, including sole reports", () => {
    const examples = suggestedPairs(graph);
    assert.deepEqual(examples.map((pair) => [0, 1, 2, 3].map((q) => pair.at(q).length)), [
      [1, 1, 1, 2], [2, 2, 2, 2], [2, 2, 2, 2], [2, 2, 2, 1], [2, 2, 2, 2],
    ]);
    const pair = compareCompanies(graph, company("scale-ai"), company("amd"));
    assert.equal(pair.at(3)[0].node.shortName, "Mehlman");
    assert.equal(pair.at(-1).length, 2);
    assert.equal(pair.at(2).find((f) => f.node.shortName === "Cornerstone")?.mask, 7);
    assert.equal(compareCompanies(graph, company("apple"), company("scale-ai")).common.length, 0);
    const links = pair.at(3)[0].links.map((l, q) => ({ ...l, reports: l.reports.filter((r) => r.quarter === q) }));
    const split = networkFor({ ...data, links });
    assert.equal(compareCompanies(split, split.nodes.get("company:scale-ai")!, split.nodes.get("company:amd")!).common.length, 0);
  });

  it("reconciles changes, including churn behind unchanged totals", () => {
    const { gained, lost, joined, departed, added, dropped, before, now } = networkChanges(graph, 3);
    assert.deepEqual([before.links.length, now.links.length, gained.length, lost.length], [196, 194, 17, 19]);
    assert.deepEqual([joined.length, departed.length, added.length, dropped.length], [9, 9, 3, 4]);
    assert.ok(dropped.every((node) => node.links.filter(now.reported).length === 1));
  });
});

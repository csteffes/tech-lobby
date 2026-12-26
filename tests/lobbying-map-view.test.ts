import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getLobbyingMap } from "../lib/lobbying-map";
import { mapView, networkFor, overviewNodes, pageSize, rankNetwork } from "../lib/lobbying-map-view";

const data = getLobbyingMap("2026-q3")!;
const graph = networkFor(data);
const sample = overviewNodes(graph);

describe("lobbying map exploration", () => {
  it("keeps the preview on the map and changes leaders without moving nodes", () => {
    const overview = mapView(graph, sample, undefined, 0);
    assert.equal(overview.edges.length, 14);
    const preview = data.preview!;
    for (const firm of preview.firms) {
      for (const company of preview.companies) {
        assert.ok(overview.edges.some((link) => link.firm === firm && link.company === company));
      }
    }
    const results = [-1, 0, 1, 2, 3].map((q) => {
      const rank = rankNetwork(graph, q);
      return [rank.clients.length, rank.firms.length, ...rank.leaders.map((node) => node.shortName).sort()];
    });
    assert.deepEqual(results, [
      [68, 131, "Mehlman"], [52, 101, "Mehlman"], [55, 108, "Invariant", "Mehlman"],
      [60, 113, "Invariant", "Mehlman"], [58, 113, "Invariant"],
    ]);
    assert.equal(overview.edges.filter(rankNetwork(graph, 3).shared).some((l) => l.company === "scale-ai"), false);
  });

  it("reaches every connection from either side, including work with no overlap", () => {
    for (const entity of graph.nodes.values()) {
      const links = [];
      for (let p = 1; p <= Math.ceil(entity.links.length / pageSize); p++) {
        const page = mapView(graph, sample, entity, p);
        assert.ok(page.focused);
        assert.equal(page.nodes[0], entity);
        assert.ok(page.nodes.length <= pageSize + 1);
        links.push(...page.edges);
      }
      assert.equal(links.length, entity.links.length);
      assert.deepEqual(new Set(links), new Set(entity.links));
    }
  });

  it("uses a smaller connected overview when the original example is unavailable", () => {
    const links = data.links.filter((l) => l.company === "microsoft");
    const partial = networkFor({ ...data, links, preview: null });
    const nodes = overviewNodes(partial);
    assert.ok(nodes.length <= 12);
    assert.ok(nodes.some((node) => node.slug === "microsoft"));
    assert.ok(nodes.every((node) => node.links.length));
    assert.ok(overviewNodes(networkFor({ ...data, links: [], preview: null })).length === 0);
  });
});

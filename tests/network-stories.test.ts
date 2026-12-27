import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { billBySlug } from "../lib/congress";
import { getLobbyingMap } from "../lib/lobbying-map";
import { mapView, networkFor } from "../lib/lobbying-map-view";
import { getNetworkResearch } from "../lib/network-research";
import { selectNetworkResearch } from "../lib/network-research-view";
import { networkStories } from "../lib/network-stories";
import { firmDisplayName } from "../lib/firm-name";
import { snapshot } from "../lib/snapshot";

const data = getLobbyingMap("2026-q3")!;
const graph = networkFor(data);
const stories = networkStories(data);
const [people, bridge, separate, chips, platforms] = stories;
const filings = new Map(snapshot.filings.map((f) => [f.documentUrl, f]));
const params = (href: string) => new URL(href, "https://lobbied.org").searchParams;

describe("reviewed Network highlights on Home", () => {
  it("leads with the 16 all-issue income disclosures and shows all four companies on the map", () => {
    assert.deepEqual(stories.map((s) => s.category), ["People", "Firms", "Firms", "Bills", "Bills"]);
    const link = params(people.action.href);
    const firm = graph.nodes.get("firm:" + link.get("firm"))!;
    const clients = mapView(graph, firm, -1, 1, link.get("all") === "1").edges.map((e) => e.node.slug);
    assert.deepEqual(clients.sort(), ["amazon", "google", "meta-platforms", "uber-technologies"]);
    const reports = people.sources.flatMap((s) => s.urls.flat().map((url) => filings.get(url)!));
    assert.equal(reports.length, 16);
    assert.ok(reports.every((f) => f.amountKind === "income" && f.amount === 45_000));
    assert.match(people.copy, /\$720,000 across all issues/);
    assert.match(bridge.copy, /748 company pairs.*only 4/);
    assert.deepEqual([params(separate.action.href).get("company"), params(separate.action.href).get("compare")], ["openai", "anthropic"]);
  });

  it("keeps every disclosure in the correct quarter and maps each diagram to actual targets", () => {
    for (const story of stories) {
      const seen = new Set<string>();
      for (const { firm, client, urls } of story.sources) {
        urls.forEach((group, i) => {
          for (const url of group) {
            const filing = filings.get(url)!;
            assert.equal(filing.periodId, data.periods[i].id);
            assert.equal(filing.clientName, client);
            assert.equal(firmDisplayName(filing.registrantName), firm);
            assert.ok(!seen.has(url));
            seen.add(url);
          }
        });
      }
      for (const { href } of [story.action, ...story.diagram.companies, ...story.diagram.labels]) {
        if (href.startsWith("/bills/")) {
          assert.ok(billBySlug(href.slice(7)));
          continue;
        }
        const query = params(href);
        assert.equal(query.get("period"), "2026-q3");
        assert.equal(query.get("quarter"), "all");
        for (const key of ["firm", "company", "compare"]) {
          if (query.has(key)) assert.ok(graph.nodes.has((key === "firm" ? "firm:" : "company:") + query.get(key)));
        }
        if (query.has("detail")) assert.ok(graph.nodes.has(query.get("detail")!));
      }
    }
  });

  it("reconciles the bill stories with the full Network and the Franklin Square client base", () => {
    const research = getNetworkResearch(data);
    for (const [story, count] of [[chips, 7], [platforms, 2]] as const) {
      const companies = story.diagram.companies.map((c) => c.slug);
      const view = selectNetworkResearch({ data, research, companies, quarter: -1 });
      const bills = view.bills.map((b) => "/bills/" + research.bills[b.index].slug);
      assert.equal(bills.length, count);
      for (const item of story.diagram.labels.slice(1)) assert.ok(bills.includes(item.href));
    }
    assert.equal(platforms.sources.flatMap((row) => row.urls.flat()).length, 43);
  });

  it("withholds stories in other windows or when a premise no longer holds", () => {
    assert.deepEqual(networkStories(getLobbyingMap("2026-q2")!), []);
    for (const story of stories) {
      const removed = new Set(story.sources.flatMap((s) => s.urls.flat()));
      const links = data.links.filter((l) => !l.reports.some((r) => removed.has(r.url)));
      assert.ok(!networkStories({ ...data, links }).some((s) => s.headline === story.headline));
    }
    const changed = data.links.map((l) => l.company === "uber-technologies" && l.firm === "jeffries-strategies-llc"
      ? { ...l, reports: l.reports.slice(1) } : l);
    const revised = networkStories({ ...data, links: changed });
    assert.deepEqual(revised.map((s) => s.headline), stories.slice(1).map((s) => s.headline));
  });
});

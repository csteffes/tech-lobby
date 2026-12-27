import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "node:test";
import logos from "../data/company-logos.json";
import { firmSlug } from "../lib/firms";
import { comparisonExample, getLobbyingMap } from "../lib/lobbying-map";
import { snapshot } from "../lib/snapshot";

const map = getLobbyingMap("2026-q3")!;
const mehlman = "mehlman-consulting-inc";
const cornerstone = "cornerstone-government-affairs-inc";

function edge(firm: string, company: string) {
  const link = map.links.find((row) => row.firm === firm && row.company === company);
  assert.ok(link, firm + " / " + company);
  return link;
}

describe("The Lobbying Network", () => {
  it("uses four reported quarters ending on the requested date, or the latest by default", () => {
    assert.equal(getLobbyingMap()?.periods.at(-1)?.id, snapshot.latestPeriodId);
    assert.deepEqual(map.periods.map((p) => p.label), ["Q4 2025", "Q1 2026", "Q2 2026", "Q3 2026"]);
    for (const period of ["", "bad", "2025-q1", "2025-q2", "2025-q3"]) {
      assert.equal(getLobbyingMap(period), null);
    }
    const history = getLobbyingMap("2025-q4")!;
    assert.deepEqual(history.periods.map((p) => p.id), ["2025-q1", "2025-q2", "2025-q3", "2025-q4"]);
  });

  it("links each matching Congress report once and keeps the original client name", () => {
    const reports = new Map(snapshot.filings.map((f) => [f.documentUrl, f]));
    const seen = new Set<string>();
    for (const link of map.links) {
      for (const report of link.reports) {
        const source = reports.get(report.url);
        assert.ok(source);
        assert.ok(!seen.has(report.url));
        seen.add(report.url);
        assert.equal(map.periods[report.quarter].id, source.periodId);
        assert.equal(report.client, source.clientName);
        assert.equal(report.posted, source.posted?.slice(0, 10));
        assert.equal(link.company, source.companySlug);
        assert.equal(link.firm, firmSlug(source.registrantName));
        assert.notEqual(link.firm, firmSlug(source.clientName));
        assert.notEqual(source.selfFiled, true);
        assert.ok(source.categories.includes("ai"));
        assert.ok(source.lobbiedHouse || source.lobbiedSenate);
        assert.ok(source.orgType === "tech-company" || source.orgType === "venture");
      }
    }
    assert.equal(seen.size, 1264);
    assert.equal(map.links.length, 413);
    assert.equal(new Set(map.links.map((l) => l.firm + "/" + l.company)).size, map.links.length);
    assert.ok(edge(mehlman, "a16z-andreessen-horowitz").shared);
    const accenture = edge("invariant-llc", "accenture");
    assert.equal(accenture.reports.length, 8);
    assert.equal(new Set(accenture.reports.map((r) => r.client)).size, 2);
    assert.equal(accenture.shared, 0b1111);
  });

  it("keeps non-overlapping filings searchable without counting them as shared", () => {
    const phoenix = edge("phoenix-strategies-inc", "ukg");
    const harbinger = edge("harbinger-strategies-llc", "ukg");
    assert.equal(phoenix.reports[0].quarter, 2);
    assert.equal(harbinger.reports[0].quarter, 3);
    assert.equal(phoenix.shared | harbinger.shared, 0);
    assert.equal(edge(mehlman, "scale-ai").shared, 0b1111);
    assert.equal(edge("the-vm-group", "scale-ai").shared, 0b1000);
    assert.equal(edge(cornerstone, "scale-ai").shared, 0b0111);
    assert.ok(edge(mehlman, "scale-ai").reports.some((r) => r.quarter === 3));
    assert.ok(!edge(cornerstone, "scale-ai").reports.some((r) => r.quarter === 3));
  });

  it("counts both X registrants together and keeps DuckDuckGo's sole firm separate", () => {
    const joseph = "the-joseph-group-llc";
    const twitter = edge(joseph, "x-corp");
    const x = edge("twinlogic-strategies-llp", "x-corp");
    assert.equal(twitter.shared, 0b1111);
    assert.equal(x.shared, 0b1111);
    assert.ok(twitter.reports.every(r => r.client === "X, INC. F/K/A TWITTER, INC."));
    assert.ok(x.reports.every(r => r.client === "X CORP. (FORMERLY TWITTER, INC.)"));
    const duck = edge(joseph, "duckduckgo");
    assert.equal(duck.shared, 0);
    assert.equal(duck.reports.length, 4);
    assert.deepEqual(map.links.filter(l => l.company === "duckduckgo"), [duck]);
  });

  it("chooses a comparison with firms in common during the selected final quarter", () => {
    const example = (data: typeof map) => comparisonExample(data)?.map((c) => c.slug);
    assert.deepEqual(example(map), ["amazon", "intuit"]);
    assert.deepEqual(example(getLobbyingMap("2026-q2")!), ["amazon", "meta-platforms"]);
    const historical = map.links.map((link) => ({
      ...link, shared: link.shared & 7, reports: link.reports.filter((report) => report.quarter < 3),
    }));
    assert.equal(comparisonExample({ ...map, links: historical }), null);
  });

  it("uses the right brands for similarly named clients and ships their marks locally", () => {
    const sources = new Map(Object.entries(logos));
    for (const [slug, domain] of Object.entries({
      wiz: "wiz.io", "armada-systems": "armada.ai", "reflection-ai": "reflection.ai", lightspeed: "lsvp.com",
    })) {
      assert.equal(sources.get(slug)?.domain, domain);
    }
    for (const slug of new Set(map.links.filter((link) => link.shared).map((link) => link.company))) {
      const mark = sources.get(slug);
      assert.ok(mark && existsSync("public" + mark.src), slug);
    }
  });

  it("ranks by distinct shared clients, with at most one count per client per firm", () => {
    const shared = map.links.filter((link) => link.shared);
    assert.equal(shared.length, 242);
    assert.equal(new Set(shared.map((link) => link.company)).size, 70);
    assert.equal(new Set(shared.map((link) => link.firm)).size, 136);
    const scores = map.firms.map(({ slug, shortName }) => {
      const links = shared.filter((link) => link.firm === slug);
      const counts = map.periods.map((_, i) => links.filter((link) => link.shared & (1 << i)).length);
      return { shortName, total: links.length, counts };
    }).sort((a, b) => b.total - a.total || a.shortName.localeCompare(b.shortName));
    assert.deepEqual(scores.slice(0, 3), [
      { shortName: "Mehlman", total: 10, counts: [9, 8, 8, 8] },
      { shortName: "Akin Gump", total: 9, counts: [7, 7, 6, 5] },
      { shortName: "Invariant", total: 9, counts: [7, 8, 8, 8] },
    ]);
  });

  it("calculates the preview from both firms’ overlapping quarters in each window", () => {
    for (const [period, counts] of Object.entries({
      "2025-q4": [2, 2], "2026-q1": [3, 3], "2026-q2": [4, 4], "2026-q3": [4, 3],
    })) {
      const data = getLobbyingMap(period)!;
      assert.deepEqual(data.preview, { firms: [mehlman, cornerstone], companies: ["amd", "scale-ai"], counts });
      for (const nodes of [data.companies, data.firms]) {
        assert.equal(new Set(nodes.map((n) => n.shortName)).size, nodes.length);
        assert.ok(nodes.every((n) => n.shortName && n.shortName.length <= 20));
      }
    }
  });
});

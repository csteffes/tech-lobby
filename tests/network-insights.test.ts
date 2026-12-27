import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getLobbyingMap } from "../lib/lobbying-map";
import type { LobbyingMapData } from "../lib/lobbying-map-types";
import { networkInsights } from "../scripts/network-insights";

const data = getLobbyingMap("2026-q3")!;
const prior = ["2025-q4", "2026-q1", "2026-q2"].map((period) => getLobbyingMap(period)!);
const review = networkInsights(data, prior);

function sample(a: number, b: number, source = data): LobbyingMapData {
  const companies = ["amazon", "microsoft"];
  const firm = source.firms[0];
  return {
    periods: source.periods, firms: [firm], preview: null,
    companies: source.companies.filter((c) => companies.includes(c.slug)),
    links: companies.map((company, i) => ({
      firm: firm.slug, company, shared: 0,
      reports: [{ quarter: i ? b : a, url: "https://example.org/" + company, posted: "", client: company }],
    })),
  };
}

describe("editorial shortlist", () => {
  it("uses the Network's actual reporting window, peer comparisons and original sources", () => {
    assert.match(review, /Q4 2025 – Q3 2026/);
    assert.match(review, /Unusual overlap \(11\)/);
    assert.match(review, /Persistent overlap \(4\)[\s\S]+out of 737 pairs/);
    assert.match(review, /Amazon and Meta.*Jeffries Strategies, Mindset Advocacy/);
    assert.match(review, /Oracle and TSMC.*Sightline Advocacy.*7 matching bill numbers/);
    assert.match(review, /Stewart Jeffries at Jeffries Strategies.*4 clients, 16 reports.*name-only/);
    assert.match(review, /Kevin Joseph at Joseph Group.*3 clients, 12 reports.*name-only.*DuckDuckGo/);
    assert.doesNotMatch(review, /Incomplete activity evidence/);
    assert.match(review, /Separate networks \([1-9]/);
    const sources = new Set(data.links.flatMap((link) => link.reports.map((r) => r.url)));
    for (const row of review.split("\n").filter((line) => line.startsWith("- "))) {
      assert.match(row, /lobbied.org\/research\/lobbying-map\?period=2026-q3&quarter=/);
      const urls = [...row.matchAll(/\]\((https:[^)]+)\)/g)].slice(1);
      assert.ok(urls.length >= 2 && urls.every((match) => sources.has(match[1])));
    }
  });

  it("checks earlier tracked history before calling a pair new at a firm", () => {
    const latest = sample(3, 3);
    const previous = sample(0, 0, prior[0]);
    previous.firms = latest.firms;
    previous.links.forEach((link) => { link.firm = latest.firms[0].slug; });
    assert.match(networkInsights(latest, []), /First observed together \(1\)/);
    assert.match(networkInsights(latest, [previous]), /First observed together \(0\)/);
    assert.match(review, /Amazon and Intuit.*quarter=2026-q3.*Duberstein Group/);
  });

  it("counts neither overlap nor separate networks when one firm reports in different quarters", () => {
    const partial = networkInsights(sample(2, 3), []);
    assert.match(partial, /out of 0 pairs/);
    assert.match(partial, /Separate networks \(0\)/);
    assert.match(partial, /Incomplete activity evidence for 2 reports/);
    assert.match(partial, /Concentrated representation \(0\)/);
  });
});

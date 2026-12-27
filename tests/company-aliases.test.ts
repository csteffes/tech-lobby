import assert from "node:assert/strict";
import { test } from "node:test";
import { mergedCompanies, currentCompanySlug } from "../lib/company-aliases";
import { companyGrowthPct } from "../lib/comparability";
import { companyBySlug, filingsForCompany, snapshot, type Filing } from "../lib/snapshot";
import { parseFollows, savedHref } from "../lib/watchlist";
import { searchSite } from "../lib/search";
import logos from "../data/company-logos.json";
import config from "../next.config";

function totalForQuarter(rows: Filing[], id: string) {
  const filings = rows.filter(f => f.periodId === id);
  const basis = filings.some(f => f.amountKind === "expenses") ? "expenses" : "income";
  return filings.filter(f => f.amountKind === basis).reduce((n, f) => n + Math.round((f.amount ?? 0) * 100), 0);
}

test("merged tech clients retain every disclosure but count outside fees only without in-house expenses", () => {
  const duck = companyBySlug("duckduckgo")!;
  const x = companyBySlug("x-corp")!;
  for (const [company, count, historicalYear] of [[duck, 9, 124_934], [x, 18, 640_000]] as const) {
    assert.equal(company.orgType, "tech-company");
    const rows = filingsForCompany(company.slug);
    const historical = rows.filter(r => r.periodId <= "2026-q3");
    assert.equal(historical.length, count);
    const periods = snapshot.periods.map(p => p.id);
    const total = (window: string[]) => window.reduce((sum, id) => sum + totalForQuarter(rows, id), 0) / 100;
    assert.equal(total(periods.filter(id => id <= "2026-q3").slice(-4)), historicalYear);
    assert.equal(company.trailing4Amount, total(periods.slice(-4)));
    assert.equal(company.filingCount, rows.length);
    assert.equal(new Set(rows.map(r => r.uuid)).size, rows.length);
    assert.equal(company.outsideFirmCount, new Set(rows.filter(r => r.amountKind === "income").map(r => r.registrantName)).size);
    assert.deepEqual(company.aliases, [...new Set(rows.map(r => r.clientName))].sort().slice(0, 8));
    assert.ok(rows.every(r => r.companyName === company.name && r.orgType === company.orgType));
    for (const [value, prior] of [[company.qoqPct, periods.at(-2)], [company.yoyPct, periods.at(-5)]] as const) {
      const expected = companyGrowthPct(company, prior, snapshot.latestPeriodId);
      if (expected === null) assert.equal(value, null);
      else assert.ok(value !== null && Math.abs(value - expected) <= 0.050001);
    }
  }
  assert.equal(duck.byPeriod["2026-q3"].amount, 32_446);
  assert.equal(companyGrowthPct(duck, "2025-q3", "2026-q3"), null);
  assert.equal(x.byPeriod["2026-q2"].amount, 190_000);
  assert.equal(x.byPeriod["2026-q3"].amount, 70_000);
  assert.equal(companyGrowthPct(x, "2026-q2", "2026-q3"), null);
  const firms = filingsForCompany(x.slug).filter(r => r.periodId <= "2026-q3" && r.amountKind === "income");
  assert.equal(new Set(firms.map(r => r.registrantName)).size, 2);
  assert.equal(logos.duckduckgo.domain, "duckduckgo.com");
  assert.equal(logos["x-corp"].domain, "x.com");
});

test("old profiles, preview links, network selections and saved follows resolve to one company", async () => {
  const redirects = await config.redirects!();
  for (const [old, { slug, name }] of mergedCompanies) {
    assert.equal(companyBySlug(old), undefined);
    assert.equal(filingsForCompany(old).length, 0);
    assert.equal(currentCompanySlug(old), slug);
    assert.equal(companyBySlug(slug)?.name, name);
    for (const path of ["/companies/", "/share/companies/"]) {
      const ext = path.startsWith("/share/") ? ".jpg" : "";
      const redirect = redirects.find(r => r.source === path + old + ext);
      assert.equal(redirect?.destination, path + slug + ext);
      assert.equal(redirect?.permanent, true);
    }
    const original = { kind: "org", slug: old, name: old, href: "/companies/" + old };
    const saved = parseFollows(JSON.stringify([{ kind: "org", slug, name }, original]));
    assert.equal(saved.length, 1);
    assert.equal(saved[0].slug, slug);
    assert.equal(saved[0].name, name);
    assert.equal(savedHref(saved[0], {}), "/companies/" + slug);
  }
});

test("searching either filed name finds one company profile", () => {
  for (const [query, slug] of [
    ["Twitter", "x-corp"], ["X Corp.", "x-corp"],
    ["Duck Duck Go", "duckduckgo"], ["DuckDuckGo", "duckduckgo"],
  ]) {
    const hits = searchSite(query).find(g => g.type === "organization")?.hits;
    assert.deepEqual(hits?.map(hit => hit.id), [slug]);
  }
});

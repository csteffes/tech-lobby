import assert from "node:assert/strict";
import { test } from "node:test";
import { mergedCompanies, currentCompanySlug } from "../lib/company-aliases";
import { companyBySlug, filingsForCompany } from "../lib/snapshot";
import { parseFollows, savedHref } from "../lib/watchlist";
import { searchSite } from "../lib/search";
import logos from "../data/company-logos.json";
import config from "../next.config";

test("merged tech clients retain every disclosure but count outside fees only without in-house expenses", () => {
  const duck = companyBySlug("duckduckgo")!;
  const x = companyBySlug("x-corp")!;
  for (const [company, count] of [[duck, 9], [x, 18]] as const) {
    assert.equal(company.orgType, "tech-company");
    assert.equal(company.filingCount, count);
    const rows = filingsForCompany(company.slug);
    assert.equal(new Set(rows.map(r => r.uuid)).size, count);
    assert.deepEqual(company.aliases, [...new Set(rows.map(r => r.clientName))].sort());
    assert.ok(rows.every(r => r.companyName === company.name && r.orgType === company.orgType));
  }
  assert.equal(duck.byPeriod["2026-q3"].amount, 32_446);
  assert.equal(duck.trailing4Amount, 124_934);
  assert.equal(duck.yoyPct, null);
  assert.equal(x.byPeriod["2026-q2"].amount, 190_000);
  assert.equal(x.byPeriod["2026-q3"].amount, 70_000);
  assert.equal(x.trailing4Amount, 640_000);
  assert.equal(x.qoqPct, null);
  assert.equal(x.outsideFirmCount, 2);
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

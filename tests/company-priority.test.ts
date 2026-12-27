import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FeaturedCompanies } from "../app/money/featured-companies";
import { CompanyShortcuts } from "../components/company-priority";
import { compareCompanyPriority } from "../lib/company-priority";
import { defaultOrganizations } from "../lib/compare";
import { fec } from "../lib/fec";
import { formatRankedMoney } from "../lib/format";
import { MAJOR_AI_COMPANIES } from "../lib/watchlist";

const featured = ["nvidia", "openai", "anthropic"];
const linksIn = (markup: string) => [...markup.matchAll(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gs)];

test("company suggestions and previews lead with the same three companies and preserve other entries", () => {
  assert.deepEqual(defaultOrganizations.slice(0, 3), featured);
  assert.deepEqual(MAJOR_AI_COMPANIES.slice(0, 3).map(c => c.slug), featured);
  assert.deepEqual(["amazon", "anthropic", "google", "openai", "nvidia"].sort(compareCompanyPriority),
    [...featured, "amazon", "google"]);
});

test("directory shortcuts respect matches and carry the reporting context into profiles", () => {
  const markup = renderToStaticMarkup(createElement(CompanyShortcuts, {
    filters: { period: "2025-q2", chamber: "house" },
    available: [{ slug: "anthropic" }, { slug: "google" }, { slug: "nvidia" }],
  }));
  assert.deepEqual(linksIn(markup).map(match => match[1]), [
    "/companies/nvidia?period=2025-q2&amp;chamber=house",
    "/companies/anthropic?period=2025-q2&amp;chamber=house",
  ]);
});

test("campaign highlights link to each Money tab and distinguish missing PAC gifts from reported zero", () => {
  const pacTotals = new Map([["anthropic", 12000], ["openai", 0]]);
  const markup = renderToStaticMarkup(createElement(FeaturedCompanies, { pacTotals }));
  const links = linksIn(markup);
  assert.deepEqual(links.map(match => match[1]), featured.map(slug => `/companies/${slug}?tab=money`));
  for (const [index, slug] of featured.entries()) {
    const text = links[index][2].replace(/<[^>]+>/g, "");
    assert.ok(text.includes("Personal gifts" + formatRankedMoney(fec.employeeGifts[slug].amount)));
    assert.ok(text.endsWith("PAC to candidates" + ["No match", "$0", "$12K"][index]));
  }
});

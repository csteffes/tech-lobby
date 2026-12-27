import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import HomePage from "../app/page";
import { billClients } from "../lib/filing-bills";
import { featuredOverlap, homeRanking, spendingContrast } from "../lib/home-brief";
import { companiesInScope, snapshot } from "../lib/snapshot";

test("the comparison uses the same quarter range as the two company disclosure links", () => {
  const ranking = homeRanking();
  assert.deepEqual(ranking.periods, snapshot.periods.slice(-4));
  assert.equal(ranking.leaders.length, 5);
  const html = renderToStaticMarkup(createElement(HomePage));
  assert.match(html, /Top tech spenders/);
  assert.match(html, /Federal lobbying, all issues/);
  assert.ok(html.includes(`href="/trends?period=${ranking.filters.period}&amp;window=qoq&amp;chamber=congress&amp;scope=tech-company"`));
  assert.doesNotMatch(html, /Biggest increases|Also tracking|Tech PAC gifts|What changed this week/);
  for (const href of ["/companies?", "/trends?", "/feed", "/money/bill-sponsors", "/research/insights", "/research/lobbying-map"]) {
    assert.ok(html.includes('href="' + href));
  }
  for (const row of ranking.leaders) {
    const href = "/companies/" + row.slug + "?period=" + ranking.filters.period + "&amp;window=trailing4&amp;chamber=congress&amp;tab=bills&amp;view=disclosures";
    assert.ok(html.includes(href));
  }
  if (snapshot.latestPeriodId === "2026-q3") {
    assert.equal(ranking.contrast?.first.slug, "meta-platforms");
    assert.equal(ranking.contrast?.peer.slug, "google");
    assert.match(html, /Google named 53 tracked bills/);
    assert.match(html, /Meta’s 20/);
  }
});

test("a comparison needs like-for-like expenses and more bills for a smaller spender", () => {
  const [first, second] = homeRanking().leaders;
  const high = { ...first, amount: 200, expensesOnly: true, measures: 2, bills: 2 };
  const low = { ...second, amount: 100, expensesOnly: true, measures: 3, bills: 3 };
  assert.equal(spendingContrast([high, low])?.ratio, 2);
  assert.equal(spendingContrast([high, { ...low, amount: null }]), null);
  assert.equal(spendingContrast([high, { ...low, expensesOnly: false }]), null);
  assert.equal(spendingContrast([high, { ...low, bills: 1, measures: 1 }]), null);
  assert.equal(spendingContrast([high, { ...low, measures: 4 }]), null);
  assert.equal(spendingContrast([]), null);
});

test("the graphic partitions unique tech clients by actual lobbying filings across the two bills", () => {
  const pair = featuredOverlap();
  assert.ok(pair);
  const tech = new Set(companiesInScope("tech-company").map(c => c.slug));
  const clients = (slug: string) => new Set([...billClients(slug).keys()].filter(id => tech.has(id)));
  const house = clients(pair.house.slug), senate = clients(pair.senate.slug);
  const all = new Set([...house, ...senate]);
  assert.equal(pair.total, all.size);
  assert.equal(pair.total, pair.both.length + pair.houseOnly.length + pair.senateOnly.length);
  assert.deepEqual(new Set(pair.both.map(c => c.slug)), new Set([...house].filter(id => senate.has(id))));
  assert.deepEqual(new Set(pair.houseOnly.map(c => c.slug)), new Set([...house].filter(id => !senate.has(id))));
  assert.deepEqual(new Set(pair.senateOnly.map(c => c.slug)), new Set([...senate].filter(id => !house.has(id))));
  const html = renderToStaticMarkup(createElement(HomePage));
  for (const bill of [pair.house, pair.senate]) {
    assert.ok(html.includes("/bills/" + bill.slug + "?evidence=lobbying#tech-ties"));
    for (const row of bill.lobbying) assert.ok(html.includes(row.records[0].sources[0].url.replaceAll("&", "&amp;")));
  }
});

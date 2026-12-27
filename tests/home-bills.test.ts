import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HomeBills } from "../components/home-bills";
import { bills, legislatorBySlug } from "../lib/congress";
import { isStandaloneBill } from "../lib/dashboard";
import { billClients, quarterOf } from "../lib/filing-bills";
import { homeBill, homeBills } from "../lib/home-bills";
import { companiesInScope, snapshot } from "../lib/snapshot";

test("the latest bills distinguish reports still pending from earlier gifts to sponsors", () => {
  const html = renderToStaticMarkup(createElement(HomeBills));
  const newest = homeBills("newest", 3);
  assert.equal(html.includes("await lobbying reports"), newest.some(b => b.pending));
  let before = 0;
  for (const bill of newest) {
    assert.ok(html.includes('href="/bills/' + bill.slug + '"'));
    const gifts = bill.campaigns.flatMap(t => t.records)
      .filter(r => r.kind === "PAC" && r.role === "Sponsor · " + bill.sponsorName);
    if (gifts.length && gifts.every(r => r.latestGift && bill.introduced && r.latestGift < bill.introduced)) before++;
    for (const gift of gifts) {
      assert.ok(gift.latestGift);
      assert.ok(html.includes(gift.sources[0].url.replaceAll("&", "&amp;")));
    }
  }
  assert.equal(html.match(/All listed gifts came before the bill’s introduction/g)?.length ?? 0, before);
});

test("all three rankings use the same standalone bills and distinguish introductions from actions", () => {
  const standalone = bills.filter(isStandaloneBill);
  const newest = homeBills("newest", Infinity);
  const action = homeBills("action", Infinity);
  const companies = homeBills("companies", Infinity);
  for (const rows of [newest, action, companies]) {
    assert.deepEqual(rows.map(b => b.slug).sort(), standalone.map(b => b.slug).sort());
  }
  assert.deepEqual(homeBills(), newest.slice(0, 6));
  assert.deepEqual(homeBills("action", 0), []);
  assert.equal(homeBill("hr1"), undefined);
  assert.equal(homeBill("unknown"), undefined);
  for (let i = 1; i < standalone.length; i++) {
    assert.ok((newest[i - 1].introduced ?? "") >= (newest[i].introduced ?? ""));
    assert.ok((action[i - 1].latestAction.date ?? "") >= (action[i].latestAction.date ?? ""));
    const a = companies[i - 1], b = companies[i];
    assert.ok(a.companyCount > b.companyCount || (a.companyCount === b.companyCount &&
      (a.quarterCount > b.quarterCount || (a.quarterCount === b.quarterCount && a.reportCount >= b.reportCount))));
  }
  for (const bill of standalone) {
    const row = homeBill(bill.slug)!;
    assert.equal(row.url, bill.url);
    assert.equal(row.pending, Boolean(bill.introduced && quarterOf(bill.introduced) > snapshot.latestPeriodId));
    if (row.pending) assert.equal(row.companyCount, 0);
    if (row.sponsorSlug) assert.equal(legislatorBySlug(row.sponsorSlug)?.id, bill.sponsor);
  }
});

test("tech clients, reports and quarters reconcile independently to accepted bill references", () => {
  const tech = new Set(companiesInScope("tech-company").map(c => c.slug));
  for (const row of homeBills("companies", Infinity)) {
    const clients = new Map([...billClients(row.slug)].filter(([slug]) => tech.has(slug)));
    const all = [...clients.values()].flat();
    assert.equal(row.companyCount, clients.size);
    assert.equal(row.reportCount, new Set(all.map(f => f.uuid)).size);
    assert.equal(row.quarterCount, new Set(all.map(f => f.periodId)).size);
    assert.deepEqual(row.lobbying.map(t => t.slug).sort(), [...clients.keys()].sort());
    for (const [i, tie] of row.lobbying.entries()) {
      const filings = clients.get(tie.slug)!;
      assert.equal(tie.reportCount, new Set(filings.map(f => f.uuid)).size);
      assert.equal(tie.quarterCount, new Set(filings.map(f => f.periodId)).size);
      assert.deepEqual(tie.records.flatMap(r => r.sources.map(s => s.url)), filings.map(f => f.documentUrl));
      const prev = row.lobbying[i - 1];
      if (prev) assert.ok(prev.quarterCount > tie.quarterCount ||
        (prev.quarterCount === tie.quarterCount && prev.reportCount >= tie.reportCount));
    }
  }
});

test("a company may have multiple ties, each with its own evidence and legislative role", () => {
  const takeItDown = homeBill("s146")!;
  for (const [group, kind] of [
    [takeItDown.lobbying, "Lobbying"], [takeItDown.endorsements, "Endorsement"],
    [takeItDown.nonprofits, "Nonprofit"], [takeItDown.campaigns, "PAC"],
  ] as const) {
    const meta = group.find(t => t.slug === "meta-platforms")!;
    assert.ok(meta.records.length && meta.records.every(r => r.kind === kind && r.sources.length));
  }
  assert.ok(takeItDown.endorsements.some(t => t.slug === "snap"));
  assert.ok(!takeItDown.lobbying.some(t => t.slug === "snap"));
  assert.deepEqual(homeBill("hr633")!.endorsements, []);
  const chip = homeBill("hr3447")!;
  assert.deepEqual(chip.endorsements, []);
  const anthropic = chip.campaigns.find(t => t.slug === "anthropic")!;
  assert.ok(anthropic.records.some(r => r.kind === "PAC" && r.role === "Sponsor · Bill Huizenga"));
  assert.ok(anthropic.records.some(r => r.kind === "Employees" && r.role === "Co-lead · Bill Foster"));
  assert.ok(!homeBill("hr2385")!.campaigns.some(t => t.slug === "farsight-studios"));
});

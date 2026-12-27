import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import BillSponsorsPage from "../app/money/bill-sponsors/page";
import { displayPair } from "../components/home-pac";
import { pacPage } from "../components/home-pac-list";
import { billBySlug, legislatorById } from "../lib/congress";
import { fec } from "../lib/fec";
import { billClients } from "../lib/filing-bills";
import { homeBills } from "../lib/home-bills";
import { homePac } from "../lib/home-pac";

const summary = homePac();
const pairs = summary.pairs.map(p => displayPair(p, summary.examples.includes(p)));

test("each company/sponsor pair lists every matching standalone bill and one campaign total", () => {
  const matches = homeBills("companies", Infinity).flatMap(bill =>
    bill.lobbying.filter(firm => bill.campaigns.some(tie => tie.slug === firm.slug &&
      tie.records.some(r => r.kind === "PAC" && r.role === "Sponsor · " + bill.sponsorName)))
      .map(firm => ({ bill: bill.slug, sponsor: bill.sponsorSlug, company: firm.slug })));
  assert.equal(summary.billCount, new Set(matches.map(m => m.bill)).size);
  assert.equal(summary.sponsorCount, new Set(matches.map(m => m.sponsor)).size);
  assert.equal(summary.pairCount, new Set(matches.map(m => [m.sponsor, m.company].join("/"))).size);
  assert.equal(summary.pairCount, pairs.length);
  assert.ok(summary.pairCount < matches.length);
  assert.equal(summary.cycle, fec.cycle);
  assert.equal(summary.retrievedAt, fec.retrievedAt);
  assert.deepEqual(pairs.flatMap(p => p.bills.map(b => [p.companySlug, p.sponsorSlug, b.slug])).sort(),
    matches.map(m => [m.company, m.sponsor, m.bill]).sort());
  for (const row of summary.pairs) {
    const sponsor = legislatorById(billBySlug(row.bills[0].slug)!.sponsor)!;
    assert.equal(row.sponsorSlug, sponsor.slug);
    for (const bill of row.bills) {
      const filings = billClients(bill.slug).get(row.companySlug)!;
      assert.ok(filings.some(f => f.documentUrl === bill.reportUrl));
      assert.equal(billBySlug(bill.slug)!.sponsor, sponsor.id);
    }
    const source = new URL(row.pacUrl);
    assert.equal(source.searchParams.get("recipient_name"), sponsor.last);
    const gifts = fec.companyPacGifts.filter(g => g.entity === row.companySlug &&
      sponsor.fec.includes(g.candidateId) && g.committeeId === source.searchParams.get("committee_id"));
    assert.equal(row.pacAmount, gifts.reduce((sum, g) => sum + g.amount, 0));
    assert.equal(row.pacLast, gifts.map(g => g.last).sort().at(-1));
  }
});

test("the initial three examples rank by quarters then reports and show timing and sources", () => {
  assert.deepEqual(summary.examples.map(({ companySlug, bills: [b] }) => [companySlug, b.slug, b.quarterCount, b.reportCount]), [
    ["amazon", "hr2385", 7, 7],
    ["meta-platforms", "s146", 7, 7],
    ["google", "s1705", 6, 12],
  ]);
  assert.equal(new Set(summary.examples.map(e => e.sponsorSlug)).size, 3);
  const html = renderToStaticMarkup(createElement(BillSponsorsPage));
  assert.match(html, /href="\/money"/);
  assert.match(html, /PAC gifts to AI bill sponsors/);
  assert.match(html, /aria-label="Filter pairs by company, sponsor or bill"/);
  for (const { bills: [bill] } of summary.examples) {
    assert.ok(html.includes(`href="/bills/${bill.slug}#evidence-timeline"`));
  }
  assert.ok(html.includes("Explore all " + pairs.length + " pairs"));
  assert.equal(html.match(/LD-2 filing/g)?.length, 3);
  assert.equal(html.match(/FEC records/g)?.length, 3);
  assert.match(html, /Latest gift after enactment/);
  assert.doesNotMatch(html, /full election cycle/i);
});

test("pagination covers all pairs once and filters recognize company, sponsor and bill citations", () => {
  const first = pacPage(pairs, "", 0);
  const pages = Array.from({ length: Math.ceil(first.total / first.rows.length) }, (_, i) => pacPage(pairs, "", i));
  assert.deepEqual(pages.flatMap(page => page.rows), pairs);
  assert.ok(pages.length > 1);
  assert.ok(pacPage(pairs, "mEtA", 0).total > 1);
  const meta = pacPage(pairs, "tED cRuZ", 0).rows.find(p => p.companySlug === "meta-platforms")!;
  assert.equal(meta.bills.length, 3);
  assert.equal(meta.bills.filter(b => b.pacTiming === "after enactment").length, 1);
  assert.equal(meta.pacAmount, 2500);
  const results = pacPage(pairs, "s146", 0);
  assert.deepEqual(results, pacPage(pairs, "S. 146", 0));
  assert.deepEqual(results, pacPage(pairs, "take it down", 0));
  assert.ok(results.rows.length && results.rows.every(row => row.bills.length === 1 && row.bills[0].slug === "s146"));
  assert.equal(pacPage(pairs, "no such sponsor", 0).total, 0);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { EvidenceTimeline } from "@/app/bills/[slug]/evidence-timeline";
import { billTimeline } from "@/lib/bill-timeline";
import { memberCompanyTies } from "@/lib/campaign-ties";
import { billBySlug } from "@/lib/congress";
import { fec } from "@/lib/fec";
import { billClients } from "@/lib/filing-bills";

test("sponsor PAC totals retain their latest date and distinguish pre-introduction records", () => {
  const bill = billBySlug("hr11580")!;
  const timeline = billTimeline(bill);
  const gifts = memberCompanyTies(bill.sponsor!).flatMap(tie => tie.gifts).filter(gift => gift.kind === "PAC");
  assert.ok(gifts.length);
  for (const gift of gifts) {
    const day = timeline.days.find(d => d.date === gift.date);
    const record = day?.campaign.find(c => c.url === gift.source);
    assert.ok(record);
    assert.match(record.label, /Latest PAC entry/);
    assert.equal(record.label.includes("Before introduction"), gift.date! < bill.introduced!);
    assert.ok(record.detail.startsWith(fec.cycle + " cycle total "));
  }
  assert.equal(timeline.days.find(day => day.date === bill.introduced)?.congress[0].url, bill.url);
  const html = renderToStaticMarkup(createElement(EvidenceTimeline, timeline));
  assert.match(html, /id="evidence-timeline"/);
  assert.match(html, /Contributions to the sponsor/);
  assert.doesNotMatch(html, /<ol|Latest PAC entry/);
});

test("filings use posting days and retain all source links, including multi-report days", () => {
  const bill = billBySlug("hr3447")!;
  const clients = billClients(bill.slug);
  const { days } = billTimeline(bill, clients);
  assert.deepEqual(days.map(day => day.date), [...new Set(days.map(day => day.date))].sort());
  assert.deepEqual(days.flatMap(day => day.filings.map(row => day.date + row.url)).sort(),
    [...clients.values()].flat().map(row => row.posted!.slice(0, 10) + row.documentUrl).sort());
  assert.ok(days.some(day => day.filings.length > 1));
  assert.ok(days.some(day => day.congress.some(event => event.label === "Committee action")));
});

test("amendment submissions and roll calls stay distinct, repeated vote URLs count once", () => {
  const bill = billBySlug("hr1")!;
  const { days } = billTimeline(bill);
  for (const amendment of bill.amendments) {
    const day = days.find(d => d.date === amendment.submitted);
    assert.ok(day?.congress.some(event => event.label === amendment.number + " submitted"));
  }
  const rolls = days.flatMap(day => day.congress).filter(record => record.source === "Roll call");
  assert.deepEqual(rolls.map(event => event.url).sort(),
    [...new Set([...bill.votes, ...bill.amendments.flatMap(a => a.votes)].map(vote => vote.url))].sort());
  assert.ok(rolls.some(event => event.label.includes("SAMDT 2814") && event.detail.includes("99 yes")));
});

test("the timeline marks gifts after enactment and omits undated events", () => {
  const bill = billBySlug("s146")!;
  const { days } = billTimeline(bill);
  assert.ok(days.some(day => day.campaign.some(gift => gift.label.includes("After enactment"))));
  const missingDates = { ...bill, sponsor: null, introduced: null, actions: [], votes: [], slug: "missing" };
  assert.deepEqual(billTimeline(missingDates).days, []);
});

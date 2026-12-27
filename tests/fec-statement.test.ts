import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { campaignCycles, campaignData, cycleLabel, fec, networkTotals } from "../lib/fec";
import { reviewedSuperPacReceipts } from "../lib/nonprofit-election-receipts";
import { decemberReports } from "./fec-dates";
import network from "../data/financial-network.json";
import coverage from "../data/fec-coverage.json";

test("all covered candidate spending ties to latest committee statements with no notice overlap", () => {
  const committees = new Map(Object.entries(coverage.committees));
  for (const pac of fec.superPacs) {
    const evidence = committees.get(pac.committeeId)!;
    assert.ok(evidence.reconciled);
    assert.equal(evidence.through, pac.through);
    assert.equal(evidence.gap, 0);
    assert.equal(evidence.reported, pac.independentExpenditures);
    const entries = fec.independentExpenditures.filter(row => row.committeeId === pac.committeeId);
    const cents = entries.reduce((sum, row) => sum + Math.round(row.amount * 100), 0);
    assert.equal(cents, Math.round(pac.itemizedIndependentExpenditures * 100));
    assert.equal(cents, evidence.reports.reduce((sum, r) => sum + r.independentCents, 0));
    assert.ok(entries.every(row => row.basis === "regular" && row.reports.length > 0
      && row.reports.every(file => evidence.reports.some(report => report.file === file && !report.lineGapCents))));
    const notices = fec.provisionalExpenditures.filter(row => row.committeeId === pac.committeeId);
    assert.ok(notices.every(row => row.basis === "notice" && row.first && row.first > evidence.through));
  }
  for (const id of network.held) {
    assert.equal(committees.get(id)?.reconciled, false);
    assert.ok(!network.spending.some(row => row.committeeId === id));
  }
  assert.equal(networkTotals().reported, networkTotals().itemized);
  if (decemberReports) {
    assert.equal(networkTotals().itemized, 61456332.98);
    for (const [name, amount] of Object.entries({ Bores: 15034048.24, Poindexter: 570203.89, Brooks: 249750 })) {
      const row = fec.independentExpenditures.find(entry => entry.committeeId === "C00928374" && entry.candidate.includes(name));
      assert.equal(row?.amount, amount);
    }
  }
});

test("receipt totals use affirmative Schedule A classifications and preserve exact cents", () => {
  const reviewed = new Map(coverage.receiptChecks.map(r => [r.file + "/" + r.transactionId, r]));
  for (const gift of fec.orgGifts) {
    const row = reviewed.get(gift.file + "/" + gift.transactionId)!;
    assert.ok(["contribution", "in-kind"].includes(row.classification));
    assert.equal(gift.classification, row.classification);
    assert.equal(gift.amountCents, row.amountCents);
    assert.equal(gift.amountCents, Math.round(gift.amount * 100));
    assert.ok(row.sha256 && row.sourceUrl && row.line);
  }
  assert.ok(!fec.orgGifts.some(g => /\brevenue\b|monetization|refund|offset/i.test(g.purpose)));
  assert.ok(fec.executiveGifts.every(g => g.reportedEmployer.trim().length > 0));
  if (decemberReports) {
    const advertising = coverage.receiptChecks.filter(r => r.committeeId === "C00725820" && r.classification === "advertising revenue");
    assert.equal(advertising.length, 9);
    assert.equal(advertising.reduce((s, r) => s + r.amountCents, 0), 17145768);
    assert.equal(fec.orgGifts.length, 10);
  }
});

test("discovery is separate from attribution and has no duplicate corroborations", () => {
  const queue = JSON.parse(readFileSync("data/fec-discovery.json", "utf8"));
  assert.ok(queue.leads.every((item: { status: string; form1: string }) =>
    item.status === "Review only" && item.form1.includes("form_type=F1")));
  const matches = queue.corroboration as { committeeId: string; transactionId: string; file: string; houseDocument: string; item: number }[];
  assert.ok(matches.length > 0);
  assert.equal(new Set(matches.map(m => [m.committeeId, m.file, m.transactionId].join("/"))).size, matches.length);
  assert.equal(new Set(matches.map(m => m.houseDocument + "/" + m.item)).size, matches.length);
  assert.ok(matches.every(match => !("amount" in match)));
});

test("cycle selection cannot import a reviewed nonprofit transfer from a different period", () => {
  assert.equal(campaignData()?.cycle, campaignCycles[0]);
  assert.equal(campaignData("2026"), fec);
  assert.equal(campaignData("2027"), undefined);
  assert.equal(cycleLabel(2028), "2027–28");
  assert.deepEqual(reviewedSuperPacReceipts([], 2028), []);
});

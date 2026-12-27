import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { billBySlug } from "../lib/congress";
import { directoryRows, hasReportedAmount, matchesChamber } from "../lib/directory";
import { billsByFilingGroup, filingBillSlugs } from "../lib/filing-bills";
import { matchesScope, snapshot, type Filing } from "../lib/snapshot";
import { trendExplorer } from "../lib/trend-explorer";
import { trendBoard } from "../lib/trends";

function isBill(slug: string) {
  const type = billBySlug(slug)?.type;
  return type === "hr" || type === "s";
}

function billsIn(filings: Filing[]) {
  return new Set([...billsByFilingGroup(filings).keys()].filter(isBill));
}

describe("Trends explorer", () => {
  const latest = snapshot.latestPeriodId;
  for (const [scope, chamber, window, period] of [
    ["tech-company", "congress", "qoq", latest],
    ["tech-company", "any", "qoq", snapshot.periods[0].id],
    ["tech-association", "senate", "yoy", latest],
    ["tech-all", "house", "trailing4", latest],
    ["all", "any", "all", latest],
  ] as const) {
    it(`reconciles ${scope}, ${chamber}, ${window} with the directory and original reports`, () => {
      const board = trendBoard(scope, window, period, chamber);
      const data = trendExplorer(board, chamber);
      const filings = snapshot.filings.filter(f => matchesChamber(f, chamber) &&
        (scope === "tech-association" ? f.orgType === scope : matchesScope(f.orgType, scope)));
      const selected = filings.filter(f => board.currentPeriodIds.includes(f.periodId));
      const previous = filings.filter(f => board.priorPeriodIds.includes(f.periodId));
      const sources = new Map(selected.map(f => [f.documentUrl, f]));
      const directory = directoryRows({ scope, chamber, period, sort: "spend",
        window: window === "trailing4" || window === "all" ? window : "quarter" });
      const movers = new Map(board.movers.map(row => [row.slug, row]));

      assert.deepEqual(data.periods, board.series.map(({ periodId, label }) => ({
        id: periodId, label, bills: billsIn(filings.filter(f => f.periodId === periodId)).size,
      })));
      assert.equal(data.billCount, billsIn(selected).size);
      assert.equal(data.priorBillCount, board.windowsComplete ? billsIn(previous).size : null);
      assert.equal(data.rows.length, directory.length);
      assert.equal(data.rows.reduce((total, row) => total + (row.amount ?? 0), 0), board.amount);
      assert.equal(data.rows.reduce((n, row) => n + row.filings.length, 0), board.filings);
      for (const [i, row] of data.rows.entries()) {
        const expected = directory[i];
        assert.equal(row.slug, expected.slug);
        assert.equal(row.rank, expected.reported ? expected.rank : null);
        assert.equal(row.amount, expected.reported ? expected.amount : null);
        assert.equal(row.delta, movers.get(row.slug)?.delta);
        assert.equal(row.pct, movers.get(row.slug)?.pct);
        const prior = previous.filter(f => f.companySlug === row.slug);
        if (board.windowsComplete && prior.length) {
          assert.ok(row.priorBills);
          assert.deepEqual(new Set(row.priorBills), billsIn(prior));
        } else {
          assert.equal(row.priorBills, null);
        }
        assert.equal(row.filings.length, expected.filings);
        const distinct = new Set(row.filings.flatMap(f => f.bills));
        assert.equal(row.bills.length, distinct.size);
        assert.deepEqual(new Set(row.bills), distinct);
        for (const item of row.filings) {
          const f = sources.get(item.url);
          assert.ok(f);
          assert.equal(f.companySlug, row.slug);
          assert.equal(item.date, f.posted?.slice(0, 10) ?? "");
          assert.equal(item.period, data.periods.find(p => p.id === f.periodId)?.label);
          assert.equal(item.house, f.lobbiedHouse);
          assert.equal(item.senate, f.lobbiedSenate);
          assert.deepEqual(item.bills, filingBillSlugs(f).filter(isBill));
          sources.delete(item.url);
        }
      }
      assert.equal(sources.size, 0);
      for (const [slug, info] of Object.entries(data.bills)) {
        const bill = billBySlug(slug)!;
        assert.ok(isBill(slug));
        assert.deepEqual(info, { label: bill.label, title: bill.title });
      }
    });
  }

  it("leaves gaps where amounts are missing or reporting methods have changed", () => {
    const board = trendBoard("all", "all", latest, "congress");
    const data = trendExplorer(board, "congress");
    const profiles = new Map(snapshot.companies.map(company => [company.slug, company]));
    for (const row of data.rows) {
      const entries = profiles.get(row.slug)!.byPeriod;
      const reported = data.periods.map(({ id }) => {
        const entry = entries[id];
        return entry && matchesChamber(entry, "congress") && hasReportedAmount(row.slug, id) ? entry : null;
      });
      const methods = new Set(reported.map(entry => entry?.basis).filter(Boolean));
      assert.equal(row.basis === "mixed", methods.size > 1);
      const anchor = reported.findLast(entry => entry !== null);
      assert.deepEqual(row.history, reported.map(entry =>
        entry && anchor && entry.basis === anchor.basis && Boolean(entry.fullQuarter) === Boolean(anchor.fullQuarter)
          ? entry.amount : null));
    }
  });
});

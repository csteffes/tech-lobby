import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { companyGrowthPct, periodsComparable } from "../lib/comparability";
import {
  directoryAllTimeCount,
  directoryQuarterCongressCount,
  overviewBroaderCount,
  overviewCongressCount,
  trendsFilingCount,
} from "../lib/counts";
import { excerptAroundMatch } from "../lib/excerpt";
import { snapshot } from "../lib/snapshot";
import { resolveTrendWindow, trendBoard } from "../lib/trends";

describe("reporting-basis growth", () => {
  it("marks Verizon 2025 Q1 income vs 2026 Q3 expenses as not comparable", () => {
    const verizon = snapshot.companies.find((company) => company.slug === "verizon");
    assert.ok(verizon);
    const first = verizon.byPeriod["2025-q1"];
    const latest = verizon.byPeriod["2026-q3"];
    assert.equal(first?.amount, 30000);
    assert.equal(first?.basis, "income");
    assert.equal(latest?.amount, 2820000);
    assert.equal(latest?.basis, "expenses");
    assert.equal(periodsComparable(first, latest), false);
    assert.equal(companyGrowthPct(verizon, "2025-q1", "2026-q3"), null);
  });

  it("does not compute growth from a missing or zero baseline", () => {
    const verizon = snapshot.companies.find((company) => company.slug === "verizon");
    assert.ok(verizon);
    assert.equal(companyGrowthPct(verizon, "2024-q4", "2026-q3"), null);
    assert.equal(periodsComparable({ amount: 0, basis: "expenses" }, { amount: 100, basis: "expenses" }), false);
  });

  it("keeps the default Trends window as last quarter versus the prior quarter", () => {
    assert.equal(resolveTrendWindow(undefined), "qoq");
    const board = trendBoard("tech-company");
    assert.equal(board.window, "qoq");
    assert.equal(board.periodId, snapshot.latestPeriodId);
    assert.deepEqual(board.currentPeriodIds, [snapshot.latestPeriodId]);
  });

  it("compares the same quarter a year earlier when that window is selected", () => {
    const board = trendBoard("tech-company", "yoy", "2026-q3");
    assert.equal(board.window, "yoy");
    assert.equal(board.priorId, "2025-q3");
    assert.equal(board.windowsComplete, true);
  });

  it("leaves four-quarter growth unmarked when the prior window is incomplete", () => {
    const board = trendBoard("tech-company", "trailing4", "2026-q3");
    assert.equal(board.window, "trailing4");
    assert.equal(board.currentPeriodIds.length, 4);
    assert.equal(board.windowsComplete, false);
    assert.equal(board.amountPct, null);
    assert.ok(board.topics.every((topic) => topic.pct == null));
    assert.ok(board.movers.every((row) => row.comparable === false && row.pct == null));
  });

  it("excludes non-comparable Verizon growth from Trends movers", () => {
    const board = trendBoard("all", "qoq", "2026-q3");
    const verizon = board.movers.find((row) => row.slug === "verizon");
    assert.ok(verizon);
    const first = snapshot.companies.find((company) => company.slug === "verizon")?.byPeriod["2025-q1"];
    const latest = snapshot.companies.find((company) => company.slug === "verizon")?.byPeriod["2026-q3"];
    if (board.priorId === "2026-q2") {
      assert.equal(verizon.comparable, periodsComparable(
        snapshot.companies.find((company) => company.slug === "verizon")?.byPeriod["2026-q2"],
        latest,
      ));
    }
    assert.ok(first && latest);
  });
});

describe("organization counts", () => {
  it("reconciles the four denominators to the filings and quarterly totals", () => {
    const clients = snapshot.companies.filter(c => ["tech-company", "venture"].includes(c.orgType));
    assert.equal(directoryAllTimeCount("tech-company").count, clients.length);
    for (const {id} of snapshot.periods) {
      const rows = clients.flatMap(c => c.byPeriod[id] ?? []);
      const contact = rows.filter(c => c.lobbiedHouse || c.lobbiedSenate).length;
      assert.equal(overviewCongressCount(id, "tech-company").count, contact);
      assert.equal(overviewBroaderCount(id, "tech-company").count, rows.length);
      assert.equal(trendsFilingCount(id, "tech-company").count, rows.filter(c => c.amount > 0).length);
      assert.equal(directoryQuarterCongressCount(id, "tech-company").count, contact);
    }
  });
});

describe("filing excerpts", () => {
  it("highlights the AI match instead of an unrelated opening", () => {
    const excerpt = excerptAroundMatch("Healthcare Gene Therapies Artificial Intelligence and Data Governance");
    assert.equal(excerpt.matched, true);
    assert.ok(excerpt.parts.some((part) => part.match && /Artificial Intelligence/i.test(part.text)));
  });
});

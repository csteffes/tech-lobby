import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { directoryFilters, directoryPeriods, directoryRows, matchesChamber, withDirectoryDefaults } from "../lib/directory";
import { firmBySlug, firmFilters, firmsForScope, filingsForFirm, isOutsideFirmFiling } from "../lib/firms";
import { snapshot, totalFor } from "../lib/snapshot";
import { trendBoard } from "../lib/trends";

describe("directory rankings and reporting windows", () => {
  it("opens both listings on the last four reported quarters and preserves dated links", () => {
    for (const resolve of [directoryFilters, firmFilters]) {
      const { period, window } = resolve(withDirectoryDefaults({}));
      assert.equal(window, "trailing4");
      assert.deepEqual(directoryPeriods(period, window), snapshot.periods.slice(-4));
      assert.equal(resolve(withDirectoryDefaults({ chamber: "house" })).window, "trailing4");
      assert.equal(resolve(withDirectoryDefaults({ period: "2026-q2" })).window, "quarter");
      assert.equal(resolve(withDirectoryDefaults({ window: "quarter" })).window, "quarter");
      assert.equal(resolve(withDirectoryDefaults({ window: "all" })).window, "all");
    }
    assert.equal(directoryFilters(withDirectoryDefaults({ sort: "qoq-delta" })).sort, "qoq-delta");
  });

  it("keeps rank before search and labels only chamber exceptions", () => {
    const rows = directoryRows(directoryFilters({ period: "2026-q3" }));
    assert.equal(rows.length, totalFor("ai", "2026-q3", "tech-company")!.congressClientCount);
    assert.equal(rows.find((row) => row.slug === "google")?.rank, 3);
    assert.equal(rows.filter((row) => !row.exception).length, 219);
    assert.equal(rows.reduce((sum, row) => sum + row.amount, 0), 85_985_156);
  });

  it("keeps single-quarter totals in sync with the overview for every scope", () => {
    for (const { id: period } of snapshot.periods) {
      for (const scope of ["tech-company", "tech-all", "all"] as const) {
        const totals = totalFor("ai", period, scope);
        const rows = directoryRows(directoryFilters({ period, scope, chamber: "congress" }));
        assert.equal(rows.length, totals?.congressClientCount);
        assert.equal(rows.reduce((sum, row) => sum + row.amount, 0).toFixed(2), totals?.congressAmount.toFixed(2));
      }
    }
  });

  it("does not compare the first quarter to itself, or count future reports", () => {
    const first = directoryFilters({ period: "2025-q1", sort: "growth-7q" });
    assert.equal(first.sort, "spend");
    assert.ok(directoryRows(first).every((row) => row.pct === null && row.delta === null));
    assert.deepEqual(directoryPeriods("2025-q3", "trailing4"), []);
    const four = directoryPeriods("2026-q1", "trailing4");
    assert.deepEqual(four.map((item) => item.id), ["2025-q2", "2025-q3", "2025-q4", "2026-q1"]);
    const history = directoryPeriods("2025-q2", "all");
    assert.deepEqual(history.map((item) => item.id), ["2025-q1", "2025-q2"]);
  });

  it("uses only matching quarters and filings when a chamber is selected", () => {
    const filters = directoryFilters({ period: "2026-q1", window: "trailing4", chamber: "house" });
    const rows = directoryRows(filters);
    const periods = directoryPeriods(filters.period, filters.window).map(({ id }) => id);
    const companies = snapshot.companies.filter((company) => ["venture", "tech-company"].includes(company.orgType));
    const expected = companies.flatMap((company) => periods.map((id) => company.byPeriod[id]))
      .filter((entry) => entry && matchesChamber(entry, "house"));
    assert.equal(rows.reduce((sum, row) => sum + row.amount, 0), expected.reduce((sum, entry) => sum + entry.amount, 0));
    const filings = snapshot.filings.filter((filing) =>
      ["venture", "tech-company"].includes(filing.orgType) && periods.includes(filing.periodId) && filing.lobbiedHouse);
    assert.equal(rows.reduce((sum, row) => sum + row.filings, 0), filings.length);
  });

  it("drops mixed-basis rows when sorting by growth", () => {
    const rows = directoryRows(directoryFilters({ period: "2026-q3", sort: "growth-7q" }));
    assert.equal(rows[0].slug, "anthropic");
    assert.ok(!rows.some((row) => row.slug === "verizon"));
  });

  it("keeps organization changes blank for incomplete prior windows", () => {
    const board = trendBoard("tech-company", "trailing4", "2026-q1", "house");
    const rows = directoryRows(directoryFilters({ period: "2026-q1", chamber: "house", window: "trailing4" }));
    assert.equal(board.amount, rows.reduce((sum, row) => sum + row.amount, 0));
    assert.equal(board.series.at(-1)?.periodId, "2026-q1");
    assert.equal(board.windowsComplete, false);
    assert.equal(board.priorLabel, null);
    assert.ok(board.movers.every((row) => row.delta === null && row.pct === null));
  });
});

describe("outside firm totals", () => {
  it("uses both party names when a self-report has a contradictory flag", () => {
    const filters = firmFilters({ period: "2026-q3", chamber: "congress", scope: "tech-company", window: "quarter" });
    for (const slug of ["virtualitics-inc", "zebra-technologies-corporation"]) {
      assert.ok(!firmBySlug(slug, filters.scope, filters));
    }
    const skyline = firmBySlug("skyline-capitol-llc", filters.scope, filters);
    assert.ok(skyline?.clients.some((row) => row.slug === "virtualitics"));
    const wolf = firmBySlug("wolf-strategies", filters.scope, filters);
    assert.ok(wolf?.clients.some((row) => row.slug === "collaboration-ai"));
    assert.equal(wolf?.income, null);
    const record = snapshot.filings.find((row) => row.registrantName === "VIRTUALITICS, INC.")!;
    assert.equal(isOutsideFirmFiling({ ...record, clientName: "Virtualitics Inc", selfFiled: false }), false);
  });

  it("preserves the all-period default and distinguishes omitted amounts from zero", () => {
    const filters = firmFilters({});
    assert.equal(filters.window, "all");
    assert.equal(filters.scope, "all");
    assert.equal(filters.chamber, "any");
    const firms = firmsForScope(filters.scope, filters);
    assert.ok(!firms.some(f => f.slug === "alta-crest-llc"), "A registration alone cannot create a ranked firm");
    const missing = firms.find((item) => item.unreportedCount > 0 && item.unreportedCount === item.filingCount);
    assert.ok(missing);
    assert.equal(missing.income, null);
    assert.equal(missing.unreportedCount, missing.filingCount);
    assert.ok(missing.clients.every((client) => client.income === null));
    assert.ok(Object.values(missing.byPeriod).every((quarter) => quarter.income === null));
    assert.equal(firms.reduce((n, item) => n + item.filingCount, 0), snapshot.filings.filter(isOutsideFirmFiling).length);
  });

  it("retains only selected clients, dates and chambers on the firm and profile", () => {
    const filters = firmFilters({ period: "2026-q2", scope: "tech-association", chamber: "senate", window: "trailing4" });
    const firms = firmsForScope(filters.scope, filters);
    const periods = directoryPeriods(filters.period, filters.window).map((p) => p.id);
    assert.ok(firms.length);
    assert.ok(firms.every((firm) => firm.clients.every((client) => client.orgType === "tech-association")));
    const expected = snapshot.filings.filter((filing) => periods.includes(filing.periodId)
      && filing.orgType === "tech-association" && filing.lobbiedSenate && isOutsideFirmFiling(filing));
    assert.equal(firms.reduce((sum, row) => sum + row.filingCount, 0), expected.length);
    assert.equal(firms.reduce((sum, row) => sum + (row.income ?? 0), 0), expected.reduce((sum, row) => sum + (row.amount ?? 0), 0));
    const first = firms[0];
    assert.deepEqual(firmBySlug(first.slug, filters.scope, filters), first);
    assert.equal(filingsForFirm(first.registrantName, filters.scope, filters).length, first.filingCount);
  });

  it("keeps unreported amounts out of quarterly changes", () => {
    const rows = directoryRows(directoryFilters({ period: "2026-q3" }));
    const missing = rows.filter((row) => !row.reported);
    assert.ok(missing.length);
    assert.ok(missing.every((row) => row.delta === null && row.pct === null));
    const board = trendBoard("tech-company", "qoq", "2026-q3", "congress");
    assert.ok(board.movers.every((row) => row.reported || (row.delta === null && row.pct === null)));
  });
});

it("keeps trade groups isolated between Companies and Trends", () => {
  const rows = directoryRows(directoryFilters({ period: "2026-q3", scope: "tech-association", chamber: "senate" }));
  const trends = trendBoard("tech-association", "qoq", "2026-q3", "senate");
  assert.ok(rows.length);
  assert.equal(trends.amount.toFixed(2), rows.reduce((sum, row) => sum + row.amount, 0).toFixed(2));
  assert.equal(trends.filings, rows.reduce((sum, row) => sum + row.filings, 0));
  assert.deepEqual(new Set(trends.movers.map((row) => row.slug)), new Set(rows.map((row) => row.slug)));
});

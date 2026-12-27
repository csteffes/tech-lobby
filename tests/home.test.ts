import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { companyDashboard } from "../lib/company-dashboard";
import { trendBoard } from "../lib/trends";
import { QuarterChart } from "../components/quarter-chart";
import { periodsComparable } from "../lib/comparability";
import { quarterOverview } from "../lib/developments";
import { directoryFilters, directoryRows } from "../lib/directory";
import { formatCompactMoney, formatRankedMoney, SCOPE_OPTIONS } from "../lib/format";
import { companiesInScope, companyBySlug, snapshot, totalFor } from "../lib/snapshot";

describe("Spending tools moved from the homepage", () => {
  it("opens single quarters from Trends bars and preserves scope, chamber and window on arrows", () => {
    for (const scope of ["tech-company", "all"] as const) {
      for (const chamber of ["congress", "house"] as const) {
        for (const [index, { id: period }] of snapshot.periods.entries()) {
          const window = index < 3 ? "qoq" : "trailing4";
          const board = trendBoard(scope, window, period, chamber);
          const chart = renderToStaticMarkup(createElement(QuarterChart, { board, chamber }));
          const arrows = [...chart.matchAll(/<(?:a|span) [^>]*aria-label="(Previous|Next) quarter"[^>]*>/g)];
          assert.equal(arrows.length, 2);
          for (const [tag, direction] of arrows) {
            const to = index + (direction === "Previous" ? -1 : 1);
            const target = window === "trailing4" && to < 3 ? null : snapshot.periods[to];
            if (target) assert.ok(tag.includes(`href="/trends?period=${target.id}&amp;scope=${scope}&amp;chamber=${chamber}&amp;window=${window}"`));
            else assert.match(tag, /aria-disabled="true"/);
          }
          const bars = chart.match(/<a [^>]*aria-label="Q[1-4] [^>]*>/g) ?? [];
          assert.equal(bars.length, index + 1);
          for (const [n, bar] of bars.entries()) {
            assert.ok(bar.includes(`href="/trends?period=${snapshot.periods[n].id}&amp;scope=${scope}&amp;chamber=${chamber}&amp;window=qoq"`));
            assert.equal(bar.includes('aria-current="true"'), n === index);
            assert.equal(bar.includes("in selected period"), board.currentPeriodIds.includes(snapshot.periods[n].id));
          }
        }
      }
    }
  });

  it("ranks the largest increases and decreases on Companies using only the final quarter change", () => {
    for (const scope of ["tech-company", "all"] as const) {
      for (const { id: period } of snapshot.periods) {
        const quarter = directoryRows(directoryFilters({ period, scope }));
        const data = companyDashboard(directoryFilters({ period, scope, window: "trailing4" }));
        for (const direction of ["increases", "decreases"] as const) {
          const expected = quarter.filter(row => direction === "increases" ? Number(row.delta) > 0 : Number(row.delta) < 0)
            .sort((a, b) => Math.abs(b.delta!) - Math.abs(a.delta!)).slice(0, 5);
          assert.deepEqual(data[direction].map(row => [row.slug, row.delta]), expected.map(row => [row.slug, row.delta]));
        }
      }
    }
  });
});

describe("Homepage rankings and highlights", () => {
  it("counts organizations once and reconciles four-quarter totals and rankings with Companies", () => {
    for (const scope of ["tech-company", "all"] as const) {
      const view = quarterOverview(undefined, scope);
      const quarters = snapshot.periods.slice(-4);
      const rows = directoryRows(directoryFilters({ scope, window: "trailing4" }));
      assert.equal(view.window, "trailing4");
      assert.equal(view.count, rows.length);
      assert.equal(view.positive, rows.filter(row => row.amount > 0).length);
      assert.deepEqual(view.leaders, rows.slice(0, 5));
      for (const item of view.featured) assert.deepEqual(item.row, rows.find(row => row.slug === item.slug));
      assert.deepEqual(view.points.filter(p => p.inRange).map(p => p.id), quarters.map(p => p.id));
      const total = quarters.reduce((sum, p) => sum + totalFor("ai", p.id, scope)!.congressAmount, 0);
      assert.ok(Math.abs(view.amount - total) < 0.01);
      assert.equal(view.prior, null);
      assert.equal(view.pct, null);
      assert.equal(view.highlight.slug, rows[0].slug);
    }
  });

  it("honors dated links and only uses complete four-quarter windows", () => {
    assert.equal(quarterOverview("2026-q2", "all").window, "quarter");
    assert.equal(quarterOverview(undefined, "all", "quarter").window, "quarter");
    assert.equal(quarterOverview("2026-q2", "all", "trailing4").range, "Q3 2025 – Q2 2026");
    assert.equal(quarterOverview("2025-q3", "all", "trailing4").window, "quarter");
  });

  it("looks up featured companies in the full ranking without promoting them into the top five", () => {
    for (const scope of ["tech-company", "all"] as const) {
      for (const { id: period } of snapshot.periods) {
        const rows = directoryRows(directoryFilters({ period, scope }));
        const { leaders, featured } = quarterOverview(period, scope);
        assert.deepEqual(leaders, rows.slice(0, 5));
        assert.deepEqual(featured.map(item => item.slug), ["nvidia", "openai", "anthropic"]);
        for (const item of featured) {
          assert.deepEqual(item.row, rows.find(row => row.slug === item.slug));
        }
      }
    }
  });

  it("matches the congressional totals and top five in every quarter and scope", () => {
    for (const { id: scope } of SCOPE_OPTIONS) {
      for (const { id } of snapshot.periods) {
        const view = quarterOverview(id, scope);
        const total = totalFor("ai", id, scope)!;
        assert.equal(view.count, total.congressClientCount);
        assert.equal(view.amount, total.congressAmount);
        const active = companiesInScope(scope).flatMap((c) => {
          const entry = c.byPeriod[id];
          return entry?.lobbiedHouse || entry?.lobbiedSenate ? [entry.amount] : [];
        }).sort((a, b) => b - a);
        assert.deepEqual(view.leaders.map((row) => row.amount), active.slice(0, 5));
        assert.ok(Math.abs(active.reduce((a,b) => a+b, 0) - view.amount) < 0.01);
        if (!view.prior) {
          assert.equal(view.pct, null);
          assert.ok(view.leaders.every((row) => row.pct === null));
          assert.equal(view.highlight.slug, view.leaders[0].slug);
          continue;
        }
        const history = companyBySlug(view.highlight.slug)!.byPeriod;
        const before = history[view.prior];
        assert.ok(before.lobbiedHouse || before.lobbiedSenate);
        assert.ok(periodsComparable(before, history[id]));
        assert.equal(view.highlight.delta, history[id].amount - before.amount);
      }
    }
  });

  it("keeps the Q3 2026 comparison and exact source values", () => {
    const view = quarterOverview("2026-q3", "tech-company");
    assert.equal(view.count, 226);
    assert.equal(formatCompactMoney(view.amount), "$86.0M");
    assert.equal(view.leaders[2].slug, "google");
    assert.equal(formatRankedMoney(view.leaders[0].amount), "$5.88M");
    assert.equal(view.highlight.slug, "nvidia");
    assert.equal(view.highlight.pct, 72);
    assert.equal(view.highlight.delta, 900_000);
    assert.equal(view.highlight.amount, 2_150_000);
  });
});

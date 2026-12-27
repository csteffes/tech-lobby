import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HomeFilters } from "../components/home-filters";
import { QuarterChart } from "../components/quarter-chart";
import { periodsComparable } from "../lib/comparability";
import { quarterOverview } from "../lib/developments";
import { directoryFilters, directoryRows } from "../lib/directory";
import { formatCompactMoney, formatRankedMoney, SCOPE_OPTIONS } from "../lib/format";
import { companiesInScope, companyBySlug, snapshot, totalFor } from "../lib/snapshot";

describe("Homepage navigation", () => {
  it("keeps the four-quarter selection across scopes and opens a single quarter from each bar", () => {
    for (const scope of ["tech-company", "all"] as const) {
      const { period, points, window } = quarterOverview(undefined, scope);
      const controls = renderToStaticMarkup(createElement(HomeFilters, { period, scope, rolling: window === "trailing4" }));
      assert.match(controls, /<a [^>]*aria-current="page"[^>]*>Last 4 quarters<\/a>/);
      assert.ok(controls.includes('href="/">Tech</a>'));
      assert.ok(controls.includes('href="/?scope=all">All organizations</a>'));
      const chart = renderToStaticMarkup(createElement(QuarterChart, { points, period, scope }));
      assert.equal(chart.match(/data-active=/g)?.length, 4);
      assert.doesNotMatch(chart, /window=trailing4|aria-current="true"/);
      for (const { id } of snapshot.periods) {
        assert.ok(chart.includes(`href="/?period=${id}${scope === "all" ? "&amp;scope=all" : ""}"`));
      }
    }
  });

  it("keeps both views on the same quarter and carries the selected view through every arrow and bar", () => {
    for (const scope of ["tech-company", "all"] as const) {
      const suffix = scope === "all" ? "&amp;scope=all" : "";
      const periods = snapshot.periods;
      for (const [index, { id: period, label }] of periods.entries()) {
        const controls = renderToStaticMarkup(createElement(HomeFilters, { period, scope }));
        assert.ok(controls.includes(`>${label}</span>`));
        assert.ok(controls.includes(`href="/?period=${period}">Tech</a>`));
        assert.ok(controls.includes(`href="/?period=${period}&amp;scope=all">All organizations</a>`));
        assert.doesNotMatch(controls, /<select|tech-all/);
        const arrows = [...controls.matchAll(/<(?:a|span) [^>]*aria-label="(Previous|Next) quarter"[^>]*>/g)];
        assert.equal(arrows.length, 2);
        for (const [tag, direction] of arrows) {
          const target = periods[index + (direction === "Previous" ? -1 : 1)];
          if (target) assert.ok(tag.includes(`href="/?period=${target.id}${suffix}"`));
          else assert.match(tag, /aria-disabled="true"/);
        }
        const { points } = quarterOverview(period, scope);
        const chart = renderToStaticMarkup(createElement(QuarterChart, { points, period, scope }));
        const bars = chart.match(/<a [^>]*>/g) ?? [];
        assert.equal(bars.length, periods.length);
        for (const [n, bar] of bars.entries()) {
          assert.ok(bar.includes(`href="/?period=${periods[n].id}${suffix}"`));
          assert.equal(bar.includes('aria-current="true"'), n === index);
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

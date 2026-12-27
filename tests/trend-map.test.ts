import assert from "node:assert/strict";
import { test } from "node:test";
import type { TrendCompany } from "../lib/trend-explorer";
import { billChange, signedChange, splitTiles, tileValue, trendRanking, trendTone, type TrendMetric } from "../lib/trend-map";

function company(name: string, amount: number | null, bills: string[], delta: number | null): TrendCompany {
  return {
    name, slug: name, amount, bills, delta, priorBills: null, basis: "expenses",
    pct: null, history: [], filings: [], rank: null,
  };
}

const rows = [
  company("A", 100, ["hr1", "s2"], 3),
  company("B", 190, ["hr1"], -10),
  company("C", 70, ["s2", "s3"], 55),
  company("D", null, ["s2", "s3", "hr4"], null),
  company("E", 0, [], null),
];

test("tile coverage counts distinct bills, while increases include companies outside the map", () => {
  const spending = trendRanking(rows, "spending", 2);
  assert.deepEqual(spending.leaders.map(r => r.name), ["B", "A"]);
  assert.equal(spending.dollars, 290);
  assert.deepEqual(spending.increases.map(item => item.row.name), ["C", "A"]);
  const bills = trendRanking(rows, "bills", 2);
  assert.deepEqual(bills.leaders.map(r => r.name), ["D", "A"]);
  assert.equal(bills.uniqueBills, 4);
  assert.deepEqual(bills.increases, []);
  assert.equal(billChange(rows[0]), null);
  assert.equal(billChange({ ...rows[0], priorBills: [] }), 2);
  assert.deepEqual(trendRanking(rows.slice(-2), "spending", 20).leaders, []);
});

test("recursive splits preserve tile order and give each organization its share of the visible total", () => {
  function areas(items: TrendCompany[], metric: TrendMetric, area = 1): number[] {
    if (items.length === 1) return [area];
    const parts = splitTiles(items, metric);
    const total = parts[0].weight + parts[1].weight;
    return parts.flatMap(part => areas(part.rows, metric, area * part.weight / total));
  }
  for (const metric of ["spending", "bills"] as const) {
    const { leaders } = trendRanking(rows, metric, 20);
    const values = leaders.map(r => tileValue(r, metric));
    const total = values.reduce((n, value) => n + value, 0);
    const result = areas(leaders, metric);
    assert.equal(result.length, values.length);
    result.forEach((area, i) => assert.ok(Math.abs(area - values[i] / total) < 1e-12));
  }
});

test("heatmap changes distinguish an absent comparison from a flat result", () => {
  assert.equal(trendTone(null, "spending"), "missing");
  assert.equal(trendTone(0, "spending"), 0);
  assert.equal(trendTone(-5, "spending"), -2);
  assert.equal(trendTone(5, "bills"), 3);
  assert.equal(signedChange(44.5, true), "+44.5%");
  assert.equal(signedChange(-2), "−2");
});

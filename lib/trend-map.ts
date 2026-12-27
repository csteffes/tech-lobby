import type { TrendCompany } from "@/lib/trend-explorer";

export type TrendMetric = "spending" | "bills";

export function billChange(row: TrendCompany) {
  return row.priorBills === null ? null : row.bills.length - row.priorBills.length;
}

export function tileValue(row: TrendCompany, metric: TrendMetric) {
  return metric === "bills" ? row.bills.length : row.amount ?? 0;
}

export function trendRanking(rows: TrendCompany[], metric: TrendMetric, limit: number) {
  const leaders = rows.filter(row => tileValue(row, metric) > 0)
    .sort((a, b) => tileValue(b, metric) - tileValue(a, metric)
      || (b.amount ?? -1) - (a.amount ?? -1) || a.name.localeCompare(b.name, "en"))
    .slice(0, limit);
  const dollars = leaders.reduce((sum, row) => sum + (row.amount ?? 0), 0);
  const uniqueBills = new Set(leaders.flatMap(row => row.bills)).size;

  // Find increases across the entire selection. A company can be a large
  // mover without being among the largest spenders.
  const increases = rows.flatMap(row => {
    const delta = metric === "bills" ? billChange(row) : row.delta;
    return delta !== null && delta > 0 ? [{ row, delta }] : [];
  }).sort((a, b) => b.delta - a.delta || a.row.name.localeCompare(b.row.name, "en")).slice(0, 2);
  return { leaders, dollars, uniqueBills, increases };
}

// Bisect a ranked sequence near half of its weight. CSS splits along the
// longer side of each resulting box so geometry adapts without measuring DOM.
export function splitTiles(rows: TrendCompany[], metric: TrendMetric) {
  const total = rows.reduce((sum, row) => sum + tileValue(row, metric), 0);
  let cut = 1;
  let first = tileValue(rows[0], metric);
  for (let i = 1; i < rows.length - 1; i++) {
    const next = first + tileValue(rows[i], metric);
    if (Math.abs(next - total / 2) >= Math.abs(first - total / 2)) break;
    first = next;
    cut++;
  }
  return [{ rows: rows.slice(0, cut), weight: first }, { rows: rows.slice(cut), weight: total - first }];
}

export function trendTone(change: number | null, metric: TrendMetric) {
  if (change === null) return "missing";
  const [low, high] = metric === "spending" ? [5, 15] : [2, 5];
  const size = Math.abs(change);
  return Math.sign(change) * (size < low ? 1 : size < high ? 2 : 3);
}

export function signedChange(value: number, percent = false) {
  const abs = Math.abs(value);
  const magnitude = percent ? Number(abs.toFixed(1)) : abs;
  if (value && !magnitude) return value > 0 ? "<+0.1%" : ">−0.1%";
  return (value < 0 ? "−" : value > 0 ? "+" : "") + magnitude + (percent ? "%" : "");
}

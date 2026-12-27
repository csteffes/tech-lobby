import { growthPct } from "@/lib/comparability";
import { priorityCompanies } from "@/lib/company-priority";
import { directoryFilters, directoryPeriods, directoryRows, withDirectoryDefaults, type DirectoryRow } from "@/lib/directory";
import { previousPeriodId, snapshot, totalFor, type ScopeId } from "@/lib/snapshot";

/** Use the directory's exact population and its like-for-like comparison rules. */
export function quarterOverview(requestedPeriod: string | undefined, scope: ScopeId, requestedWindow?: string) {
  const filters = directoryFilters(withDirectoryDefaults({
    period: snapshot.periods.find(p => p.id === requestedPeriod)?.id,
    scope,
    window: requestedWindow === "quarter" || requestedWindow === "trailing4" ? requestedWindow : undefined,
  }));
  const { period, window } = filters;
  const rows = directoryRows(filters);
  const periods = directoryPeriods(period, window);
  const rolling = window === "trailing4";
  const range = rolling ? `${periods[0].label} – ${periods.at(-1)!.label}` : null;
  // Count organizations once across the window. Only compare individual quarters.
  const prior = rolling ? null : previousPeriodId(period);
  const amount = rolling
    ? rows.reduce((sum, row) => sum + row.amount, 0)
    : totalFor("ai", period, scope)?.congressAmount ?? 0;
  const before = prior ? totalFor("ai", prior, scope)?.congressAmount : undefined;
  const points = snapshot.periods.map(({ id, year }) => ({
    id, year, amount: totalFor("ai", id, scope)?.congressAmount ?? 0,
    inRange: rolling && periods.some(p => p.id === id),
  }));

  // Highlight the largest absolute change in dollars, not a jump from a tiny base.
  const mover = rows.reduce<DirectoryRow | undefined>((best, row) => {
    if (row.pct === null || row.delta === null) return best;
    return Math.abs(row.delta) > Math.abs(best?.delta ?? 0) ? row : best;
  }, undefined);

  return {
    period, window, range, amount, prior, points,
    pct: growthPct(amount, before),
    count: rows.length,
    rows,
    positive: rows.filter(row => row.amount > 0).length,
    leaders: rows.slice(0, 5),
    featured: priorityCompanies.map(company => ({
      ...company,
      row: rows.find(row => row.slug === company.slug),
    })),
    highlight: mover ?? rows[0],
  };
}

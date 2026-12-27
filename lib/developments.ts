import { growthPct } from "@/lib/comparability";
import { priorityCompanies } from "@/lib/company-priority";
import { directoryFilters, directoryRows, type DirectoryRow } from "@/lib/directory";
import { previousPeriodId, snapshot, totalFor, type ScopeId } from "@/lib/snapshot";

/** Use the directory's exact population and its like-for-like comparison rules. */
export function quarterOverview(period: string, scope: ScopeId) {
  const rows = directoryRows(directoryFilters({ period, scope }));
  const prior = previousPeriodId(period);
  const amount = totalFor("ai", period, scope)?.congressAmount ?? 0;
  const before = prior ? totalFor("ai", prior, scope)?.congressAmount : undefined;
  const points = snapshot.periods.map(({ id, year }) => ({
    id, year, amount: totalFor("ai", id, scope)?.congressAmount ?? 0,
  }));

  // Highlight the largest absolute change in dollars, not a jump from a tiny base.
  const mover = rows.reduce<DirectoryRow | undefined>((best, row) => {
    if (row.pct === null || row.delta === null) return best;
    return Math.abs(row.delta) > Math.abs(best?.delta ?? 0) ? row : best;
  }, undefined);

  return {
    amount, prior, points,
    pct: growthPct(amount, before),
    count: rows.length,
    positive: rows.filter(row => row.amount > 0).length,
    leaders: rows.slice(0, 5),
    featured: priorityCompanies.map(company => ({
      ...company,
      row: rows.find(row => row.slug === company.slug),
    })),
    highlight: mover ?? rows[0],
  };
}

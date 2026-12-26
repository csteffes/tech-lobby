import { companyGrowthDelta, growthPct } from "@/lib/comparability";
import { directoryCompanies, directoryPeriods, hasReportedAmount, matchesChamber, type DirectoryFilters } from "@/lib/directory";
import { previousPeriodId, snapshot, yoyPeriodId } from "@/lib/snapshot";

// Keep the directory's all-issue, organization-quarter accounting. Sort and text
// search can narrow the ranking, but do not change the underlying market.
export function companyDashboard({ scope, chamber, period, window }: DirectoryFilters) {
  const companies = directoryCompanies(scope);
  const selected = new Set(directoryPeriods(period, window).map((p) => p.id));
  const organizations = new Set<string>();
  const trend = snapshot.periods.map(({ id, label }) => {
    let amount: number | null = null;
    for (const company of companies) {
      const entry = company.byPeriod[id];
      if (!entry || !matchesChamber(entry, chamber)) continue;
      if (selected.has(id)) organizations.add(company.slug);
      if (hasReportedAmount(company.slug, id)) amount = (amount ?? 0) + entry.amount;
    }
    return { id, label, amount, selected: selected.has(id) };
  });
  const totals = trend.flatMap((p) => p.selected && p.amount !== null ? [p.amount] : []);
  const now = trend.find((p) => p.id === period)?.amount;
  const yearAgo = trend.find((p) => p.id === yoyPeriodId(period))?.amount;
  const previous = previousPeriodId(period);
  const increases = previous ? companies.flatMap((company) => {
    const before = company.byPeriod[previous];
    const current = company.byPeriod[period];
    if (!before || !current || !matchesChamber(before, chamber) || !matchesChamber(current, chamber)
      || !hasReportedAmount(company.slug, period) || !hasReportedAmount(company.slug, previous)) return [];
    const delta = companyGrowthDelta(company, previous, period);
    return delta && delta > 0 ? [{ name: company.name, slug: company.slug, delta }] : [];
  }).sort((a, b) => b.delta - a.delta || a.name.localeCompare(b.name)).slice(0, 5) : [];
  return {
    total: totals.length ? totals.reduce((a, b) => a + b, 0) : null,
    count: organizations.size,
    growth: now == null ? null : growthPct(now, yearAgo),
    increases,
    trend,
  };
}

export type CompanyDashboardData = ReturnType<typeof companyDashboard>;

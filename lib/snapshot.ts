import snapshotJson from "@/data/snapshot.json";
import type {
  CategoryId,
  CategoryTotal,
  CompanyProfile,
  Filing,
  ScopeId,
  Snapshot,
} from "@/lib/format";

export * from "@/lib/format";

export const snapshot = snapshotJson as Snapshot;

export const categoryNameMap: Record<string, string> = Object.fromEntries(
  snapshot.categories.map((category) => [category.id, category.name]),
);

export function periodLabel(periodId: string): string {
  return snapshot.periods.find((period) => period.id === periodId)?.label ?? periodId;
}

export function resolvePeriod(periodId?: string): string {
  if (periodId && snapshot.periods.some((period) => period.id === periodId)) {
    return periodId;
  }
  return snapshot.latestPeriodId;
}

export function resolveScope(scope?: string): ScopeId {
  if (scope === "tech-company" || scope === "tech-all" || scope === "all") {
    return scope;
  }
  return "tech-company";
}

export function previousPeriodId(periodId: string): string | null {
  const index = snapshot.periods.findIndex((period) => period.id === periodId);
  if (index <= 0) return null;
  return snapshot.periods[index - 1]?.id ?? null;
}

export function yoyPeriodId(periodId: string): string | null {
  const index = snapshot.periods.findIndex((period) => period.id === periodId);
  if (index < 4) return null;
  return snapshot.periods[index - 4]?.id ?? null;
}

export function totalsForScope(scope: ScopeId): CategoryTotal[] {
  return snapshot.totalsByScope[scope] ?? snapshot.totalsByScope["tech-company"] ?? [];
}

export function totalFor(
  categoryId: string,
  periodId: string,
  scope: ScopeId = "tech-company",
): CategoryTotal | undefined {
  return totalsForScope(scope).find(
    (total) => total.categoryId === categoryId && total.periodId === periodId,
  );
}

export function categoryTrendSummary(
  categoryId: CategoryId,
  periodId: string,
  scope: ScopeId,
) {
  const current = totalFor(categoryId, periodId, scope);
  const priorId = previousPeriodId(periodId);
  const yoyId = yoyPeriodId(periodId);
  const firstId = snapshot.periods[0]?.id ?? null;

  const prior = priorId ? totalFor(categoryId, priorId, scope) : undefined;
  const yoy = yoyId ? totalFor(categoryId, yoyId, scope) : undefined;
  const first = firstId ? totalFor(categoryId, firstId, scope) : undefined;

  const amount = current?.amount ?? 0;
  const qoqPct =
    prior && prior.amount > 0 ? ((amount - prior.amount) / prior.amount) * 100 : null;
  const yoyPct =
    yoy && yoy.amount > 0 ? ((amount - yoy.amount) / yoy.amount) * 100 : null;
  const sinceStartPct =
    first && first.amount > 0 && firstId !== periodId
      ? ((amount - first.amount) / first.amount) * 100
      : null;

  return {
    amount,
    clientCount: current?.clientCount ?? 0,
    filingCount: current?.filingCount ?? 0,
    congressAmount: current?.congressAmount ?? 0,
    congressClientCount: current?.congressClientCount ?? 0,
    newClientCount: current?.newClientCount ?? 0,
    qoqPct,
    yoyPct,
    sinceStartPct,
  };
}

export function matchesScope(orgType: CompanyProfile["orgType"], scope: ScopeId): boolean {
  if (scope === "all") return true;
  if (scope === "tech-all") return orgType === "tech-company" || orgType === "tech-association";
  return orgType === "tech-company";
}

export function companiesInScope(scope: ScopeId): CompanyProfile[] {
  return snapshot.companies.filter((company) => matchesScope(company.orgType, scope));
}

export function companyBySlug(slug: string): CompanyProfile | undefined {
  return snapshot.companies.find((company) => company.slug === slug);
}

export function topCompaniesForCategory(
  categoryId: CategoryId,
  periodId: string,
  scope: ScopeId,
  limit = 20,
) {
  return snapshot.companies
    .filter((company) => {
      if (!matchesScope(company.orgType, scope)) return false;
      const periodEntry = company.byPeriod[periodId];
      return Boolean(periodEntry && periodEntry.categories.includes(categoryId));
    })
    .map((company) => {
      const periodEntry = company.byPeriod[periodId]!;
      return {
        slug: company.slug,
        name: company.name,
        orgType: company.orgType,
        amount: periodEntry.amount,
        filingCount: periodEntry.filingCount,
        basis: periodEntry.basis,
        lobbiedHouse: periodEntry.lobbiedHouse,
        lobbiedSenate: periodEntry.lobbiedSenate,
        yoyPct: company.yoyPct,
        periodGrowthPct: company.periodGrowthPct,
      };
    })
    .sort((a, b) => b.amount - a.amount)
    .slice(0, limit);
}

export function filingsForCategory(
  categoryId: CategoryId,
  periodId: string,
  scope: ScopeId,
): Filing[] {
  return snapshot.filings.filter(
    (filing) =>
      filing.periodId === periodId &&
      filing.categories.includes(categoryId) &&
      matchesScope(filing.orgType, scope),
  );
}

export function filingsForCompany(slug: string, periodId?: string): Filing[] {
  return snapshot.filings.filter(
    (filing) =>
      filing.companySlug === slug && (!periodId || filing.periodId === periodId),
  );
}

export function buildHref(
  basePath: string,
  params: { period?: string; scope?: ScopeId },
): string {
  const search = new URLSearchParams();
  if (params.period) search.set("period", params.period);
  if (params.scope && params.scope !== "tech-company") search.set("scope", params.scope);
  const qs = search.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

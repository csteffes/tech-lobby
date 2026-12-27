import { comparableGrowthPct, periodsComparable } from "@/lib/comparability";
import {
  companiesInScope,
  previousPeriodId,
  resolvePeriod,
  resolveScope,
  snapshot,
  yoyPeriodId,
  type CompanyPeriodSummary,
  type ScopeId,
} from "@/lib/snapshot";

export type DirectoryScope = ScopeId | "tech-association";
export type Chamber = "congress" | "house" | "senate" | "any";
type DirectoryWindow = "quarter" | "trailing4" | "all";
type DirectorySort = "spend" | "qoq-delta" | "yoy-pct" | "growth-7q" | "filings";

// A snapshot subtotal can be zero when no filing disclosed an amount.
// Keep explicitly reported zeros separate from blanks.
const reportedKeys = new Set(snapshot.filings
  .filter((filing) => filing.amount != null)
  .map((filing) => `${filing.companySlug}/${filing.periodId}`));
for (const company of snapshot.companies) {
  for (const [periodId, entry] of Object.entries(company.byPeriod)) {
    if (entry.amount || entry.countedFilings) reportedKeys.add(`${company.slug}/${periodId}`);
  }
}

export function hasReportedAmount(slug: string, periodId: string) {
  return reportedKeys.has(`${slug}/${periodId}`);
}

export function resolveChamber(value?: string): Chamber {
  return value === "house" || value === "senate" || value === "any" ? value : "congress";
}

export function matchesChamber(
  entry: Pick<CompanyPeriodSummary, "lobbiedHouse" | "lobbiedSenate">,
  chamber?: string,
): boolean {
  if (chamber === "any") return true;
  if (chamber === "house") return entry.lobbiedHouse;
  if (chamber === "senate") return entry.lobbiedSenate;
  return entry.lobbiedHouse || entry.lobbiedSenate;
}

/** Never add quarters after the selected date or shorten a four-quarter window. */
export function directoryPeriods(periodId: string, window?: string) {
  const end = snapshot.periods.findIndex((period) => period.id === periodId) + 1;
  if (end === 0 || (window === "trailing4" && end < 4)) return [];
  const start = window === "all" ? 0 : window === "trailing4" ? end - 4 : end - 1;
  return snapshot.periods.slice(start, end);
}

export type DirectoryParams = {
  period?: string;
  scope?: string;
  chamber?: string;
  window?: string;
  sort?: string;
};

// Directories and profiles default to four quarters. Existing links can select
// a single quarter with just a period or a quarterly growth sort.
export function withDirectoryDefaults(params: DirectoryParams): DirectoryParams {
  if (params.period || params.window) return params;
  if (params.sort === "qoq-delta" || params.sort === "yoy-pct" || params.sort === "growth-7q") return params;
  return { ...params, window: "trailing4" };
}

export function directoryFilters(params: DirectoryParams) {
  const period = resolvePeriod(params.period);
  const scope: DirectoryScope = params.scope === "tech-association" ? params.scope : resolveScope(params.scope);
  const chamber = resolveChamber(params.chamber);
  // Older links used the period field for an aggregate window.
  const requested = params.window ?? params.period;
  const window: DirectoryWindow =
    requested === "all" || (requested === "trailing4" && directoryPeriods(period, requested).length === 4)
      ? requested
      : "quarter";
  const sort: DirectorySort =
    params.sort === "filings" ||
    (window === "quarter" && (
      (params.sort === "qoq-delta" && previousPeriodId(period)) ||
      (params.sort === "yoy-pct" && yoyPeriodId(period)) ||
      (params.sort === "growth-7q" && period !== snapshot.periods[0]?.id)
    )) ? params.sort : "spend";
  return { period, scope, chamber, window, sort };
}

export type DirectoryFilters = ReturnType<typeof directoryFilters>;

export function directoryCompanies(scope: DirectoryScope) {
  return scope === "tech-association"
    ? snapshot.companies.filter((company) => company.orgType === scope)
    : companiesInScope(scope);
}

export function directoryRows({ period, scope, chamber, window, sort }: DirectoryFilters) {
  const periods = directoryPeriods(period, window);
  const companies = directoryCompanies(scope);
  const baseline = sort === "growth-7q" ? snapshot.periods[0]?.id
    : sort === "yoy-pct" ? yoyPeriodId(period) : previousPeriodId(period);
  const growthSort = sort === "growth-7q" || sort === "yoy-pct";
  // Keep the all-issue amount for a matching organization-quarter, but count
  // individual disclosures only when the filing itself meets the chamber filter.
  const selectedIds = new Set(periods.map((item) => item.id));
  const filingCounts = new Map<string, number>();
  for (const filing of snapshot.filings) {
    if (!selectedIds.has(filing.periodId) || !matchesChamber(filing, chamber)) continue;
    filingCounts.set(filing.companySlug, (filingCounts.get(filing.companySlug) ?? 0) + 1);
  }

  const rows = companies.flatMap((company) => {
    const entries = periods.map((item) => company.byPeriod[item.id])
      .filter((entry) => entry && matchesChamber(entry, chamber));
    if (!entries.length) return [];
    const reported = periods.some(({ id }) => {
      const entry = company.byPeriod[id];
      return entry && matchesChamber(entry, chamber) && hasReportedAmount(company.slug, id);
    });
    const amount = entries.reduce((sum, entry) => sum + entry.amount, 0);
    const before = baseline ? company.byPeriod[baseline] : undefined;
    const now = window === "quarter" && reported ? entries[0] : undefined;
    const prior = before && matchesChamber(before, chamber) ? before : undefined;
    const pct = comparableGrowthPct(prior, now);
    if (growthSort && (pct === null || amount < 250_000)) return [];
    const delta = now && prior && periodsComparable(prior, now) ? now.amount - prior.amount : null;
    if (sort === "qoq-delta" && delta === null) return [];
    const house = entries.some((entry) => entry.lobbiedHouse);
    const senate = entries.some((entry) => entry.lobbiedSenate);
    const exception = house && senate ? null : house ? "House only" : senate ? "Senate only" : "No chamber listed";
    const filings = filingCounts.get(company.slug) ?? 0;
    const value = sort === "filings" ? filings : sort === "qoq-delta" ? delta : growthSort ? pct : amount;
    return [{
      slug: company.slug,
      name: company.name,
      aliases: company.aliases,
      exception,
      amount,
      reported,
      filings,
      pct,
      delta,
      value: sort === "spend" && !reported ? -1 : value ?? 0,
    }];
  });

  return rows
    .sort((a, b) => b.value - a.value || b.amount - a.amount || a.name.localeCompare(b.name))
    .map((row, index) => ({ ...row, rank: index + 1 }));
}

export type DirectoryRow = ReturnType<typeof directoryRows>[number];

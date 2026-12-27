import type { CompanyPeriodSummary, CompanyProfile } from "@/lib/format";

export type PeriodLike = Pick<CompanyPeriodSummary, "amount" | "basis" | "countedFilings" | "fullQuarter"> | undefined;

/** Two quarters compare only when both totals exist, rest on the same reporting basis, and the baseline is above zero. */
export function periodsComparable(before: PeriodLike, now: PeriodLike): boolean {
  if (!before || !now) return false;
  if (before.basis !== now.basis || before.countedFilings === 0 || now.countedFilings === 0) return false;
  if (Boolean(before.fullQuarter) !== Boolean(now.fullQuarter)) return false;
  if (!(before.amount > 0)) return false;
  return true;
}

export function growthPct(now: number, before: number | undefined | null): number | null {
  if (before == null || !(before > 0) || !Number.isFinite(now) || !Number.isFinite(before)) return null;
  return ((now - before) / before) * 100;
}

export function comparableGrowthPct(before: PeriodLike, now: PeriodLike): number | null {
  if (!periodsComparable(before, now) || !now || !before) return null;
  return growthPct(now.amount, before.amount);
}

export function companyPeriod(company: CompanyProfile, periodId: string | null | undefined): CompanyPeriodSummary | undefined {
  if (!periodId) return undefined;
  return company.byPeriod[periodId];
}

export function companyGrowthPct(
  company: CompanyProfile,
  fromPeriodId: string | null | undefined,
  toPeriodId: string | null | undefined,
): number | null {
  return comparableGrowthPct(companyPeriod(company, fromPeriodId), companyPeriod(company, toPeriodId));
}

export function companyGrowthDelta(
  company: CompanyProfile,
  fromPeriodId: string | null | undefined,
  toPeriodId: string | null | undefined,
): number | null {
  const before = companyPeriod(company, fromPeriodId);
  const now = companyPeriod(company, toPeriodId);
  if (!periodsComparable(before, now) || !before || !now) return null;
  return now.amount - before.amount;
}

export function comparabilityNote(
  before: PeriodLike,
  now: PeriodLike,
): "Not comparable" | null {
  return periodsComparable(before, now) ? null : "Not comparable";
}

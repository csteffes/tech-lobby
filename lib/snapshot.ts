import snapshotJson from "@/data/snapshot.json";

export type CategoryId =
  | "ai"
  | "semiconductors"
  | "cloud"
  | "cybersecurity"
  | "telecom"
  | "crypto"
  | "autonomous-vehicles";

export type Period = {
  id: string;
  year: number;
  period: string;
  label: string;
};

export type Category = {
  id: CategoryId;
  name: string;
  summary: string;
};

export type CategoryTotal = {
  categoryId: CategoryId;
  periodId: string;
  amount: number;
  clientCount: number;
  filingCount: number;
};

export type ClientSpend = {
  categoryId: CategoryId;
  periodId: string;
  clientName: string;
  amount: number;
  filingCount: number;
  basis: "income" | "expenses";
};

export type Filing = {
  uuid: string;
  clientName: string;
  registrantName: string;
  periodId: string;
  posted: string | null;
  amount: number | null;
  amountKind: "income" | "expenses" | null;
  categories: CategoryId[];
  excerpt: string;
  documentUrl: string;
  issues: string[];
};

export type Snapshot = {
  retrievedAt: string | null;
  sourceName: string;
  sourceUrl: string;
  citation: string;
  periods: Period[];
  latestPeriodId: string;
  categories: Category[];
  totals: CategoryTotal[];
  clients: ClientSpend[];
  filings: Filing[];
  filingCount: number;
};

export const snapshot = snapshotJson as Snapshot;

export function formatMoney(amount: number | null | undefined): string {
  if (amount == null) return "Not reported";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatCompactMoney(amount: number): string {
  const abs = Math.abs(amount);
  if (abs >= 1_000_000_000) return `$${(amount / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `$${(amount / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `$${(amount / 1_000).toFixed(0)}K`;
  return formatMoney(amount);
}

export function periodLabel(periodId: string): string {
  return snapshot.periods.find((period) => period.id === periodId)?.label ?? periodId;
}

export function resolvePeriod(periodId?: string): string {
  if (periodId && snapshot.periods.some((period) => period.id === periodId)) {
    return periodId;
  }
  return snapshot.latestPeriodId;
}

export function totalFor(categoryId: string, periodId: string): CategoryTotal | undefined {
  return snapshot.totals.find(
    (total) => total.categoryId === categoryId && total.periodId === periodId,
  );
}

export function previousPeriodId(periodId: string): string | null {
  const index = snapshot.periods.findIndex((period) => period.id === periodId);
  if (index <= 0) return null;
  return snapshot.periods[index - 1]?.id ?? null;
}

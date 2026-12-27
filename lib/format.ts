export type CategoryId = "ai";

export type OrgType = "tech-company" | "venture" | "tech-association" | "nonprofit" | "other";
export type ScopeId = "tech-company" | "tech-all" | "all";

export type Period = {
  id: string;
  year: number;
  provisional?: boolean;
  period: string;
  label: string;
};

export type Category = {
  id: CategoryId;
  name: string;
  shortName: string;
  summary: string;
  topAgencies: string[];
};

export type CategoryTotal = {
  categoryId: CategoryId;
  periodId: string;
  amount: number;
  clientCount: number;
  filingCount: number;
  congressAmount: number;
  congressClientCount: number;
  newClientCount: number;
};

export type CompanyPeriodSummary = {
  amount: number;
  filingCount: number;
  basis: "income" | "expenses";
  categories: CategoryId[];
  lobbiedHouse: boolean;
  lobbiedSenate: boolean;
  /** True when the total uses every filing of the quarter, not only those that mention AI. */
  fullQuarter?: boolean;
  countedFilings?: number;
  bills?: string[];
};

export type CompanyFirm = {
  name: string;
  amount: number;
  filingCount: number;
};

export type CompanyProfile = {
  slug: string;
  name: string;
  orgType: OrgType;
  description: string;
  aliases: string[];
  categories: CategoryId[];
  lobbiedHouse: boolean;
  lobbiedSenate: boolean;
  lobbiedCongress: boolean;
  latestAmount: number;
  priorAmount: number;
  yoyAmount: number;
  firstAmount: number;
  trailing4Amount: number;
  allPeriodAmount: number;
  qoqDelta: number | null;
  qoqPct: number | null;
  yoyPct: number | null;
  periodGrowthPct: number | null;
  filingCount: number;
  activeQuarters: number;
  outsideFirmCount: number;
  topAgencies: string[];
  firms: CompanyFirm[];
  byPeriod: Record<string, CompanyPeriodSummary>;
  lobbyistCount?: number;
  bills?: string[];
};

export type Filing = {
  uuid: string;
  formType?: string;
  amountStatus?: "reported" | "zero" | "below-threshold" | "undisclosed";
  expenseMethod?: string | null;
  replaces?: string[];
  registrantId?: number | null;
  clientId?: number | null;
  houseId?: string;
  houseDocument?: string;
  replacedUuids?: string[];
  activitySource?: string;
  aiContactHouse?: boolean;
  aiContactSenate?: boolean;
  companySlug: string;
  companyName: string;
  orgType: OrgType;
  clientName: string;
  registrantName: string;
  periodId: string;
  posted: string | null;
  amount: number | null;
  amountKind: "income" | "expenses" | null;
  categories: CategoryId[];
  lobbiedHouse: boolean;
  lobbiedSenate: boolean;
  agencies: string[];
  excerpt: string;
  matchedPhrase?: string;
  selfFiled?: boolean | null;
  documentUrl: string;
  bills?: string[];
};

export type Snapshot = {
  retrievedAt: string | null;
  sourceName: string;
  sourceUrl: string;
  citation: string;
  periods: Period[];
  latestPeriodId: string;
  categories: Category[];
  totalsByScope: Record<ScopeId, CategoryTotal[]>;
  companies: CompanyProfile[];
  filings: Filing[];
  filingCount: number;
};

export const CATEGORY_COLORS: Record<CategoryId, string> = {
  ai: "#1f5fff",
};

export const SCOPE_OPTIONS: { id: ScopeId; label: string; description: string }[] = [
  {
    id: "tech-company",
    label: "Tech",
    description: "Technology companies and venture firms whose filings discuss artificial intelligence.",
  },
  {
    id: "tech-all",
    label: "Tech + trade groups",
    description: "Technology companies plus industry coalitions lobbying on AI.",
  },
  {
    id: "all",
    label: "All organizations",
    description: "Every filer whose specific-issue text discusses AI, including non-tech corporations and broad trade groups.",
  },
];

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
  const sign = amount < 0 ? "-" : "";
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(0)}K`;
  return formatMoney(amount);
}

/** Retain the tens of thousands place when comparing neighboring rows. */
export function formatRankedMoney(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (abs >= 1_000_000_000) return formatCompactMoney(amount);
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${Number((abs / 1_000).toFixed(1))}K`;
  return formatMoney(amount);
}

export function formatSignedPct(value: number | null | undefined): string | null {
  if (value == null || !Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  if (rounded === 0) return "0%";
  return `${rounded > 0 ? "+" : ""}${rounded}%`;
}

export function orgTypeLabel(orgType: OrgType): string {
  if (orgType === "tech-company") return "Tech company";
  if (orgType === "venture") return "Venture firm";
  if (orgType === "tech-association") return "Tech trade group";
  if (orgType === "nonprofit") return "Nonprofit";
  return "Other organization";
}

export function scopeLabel(scope: ScopeId): string {
  return SCOPE_OPTIONS.find((item) => item.id === scope)?.label ?? "Tech companies";
}

export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return "";
  const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(iso);
  if (!match) return iso;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3] ?? 1)))
    .toLocaleDateString("en-US", { month: "short", day: match[3] ? "numeric" : undefined, year: "numeric", timeZone: "UTC" });
}

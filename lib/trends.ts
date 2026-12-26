import { bills } from "@/lib/congress";
import { fec, networkTotals } from "@/lib/fec";
import { issues } from "@/lib/evidence";
import { periodsComparable } from "@/lib/comparability";
import {
  companiesInScope,
  filingsForPeriod,
  previousPeriodId,
  snapshot,
  totalsForScope,
  yoyPeriodId,
  type ScopeId,
} from "@/lib/snapshot";

export type TrendWindowId = "qoq" | "yoy" | "trailing4";

export const TREND_WINDOWS: { id: TrendWindowId; label: string }[] = [
  { id: "qoq", label: "Last quarter vs prior quarter" },
  { id: "yoy", label: "Same quarter a year earlier" },
  { id: "trailing4", label: "Last four quarters vs four before" },
];

export function resolveTrendWindow(value?: string): TrendWindowId {
  if (value === "yoy" || value === "trailing4") return value;
  return "qoq";
}

/** Phrases counted in filing issue text. A match is a mention, not a dollar amount. */
export const TOPIC_PATTERNS: { slug: string; pattern: RegExp }[] = [
  { slug: "preemption", pattern: /preempt|moratorium on state|state artificial intelligence law/i },
  { slug: "open-source", pattern: /open[- ]source|open[- ]weight/i },
  { slug: "safety-requirements", pattern: /ai safety|frontier (ai|model)|catastrophic risk/i },
  { slug: "licensing", pattern: /\blicens/i },
  { slug: "compute-thresholds", pattern: /compute threshold|floating[- ]point operations|\bflops?\b|10\^?2[0-9]/i },
  { slug: "export-controls", pattern: /export control|export administration|semiconductor|advanced chip/i },
  { slug: "copyright", pattern: /copyright|fair use|training data/i },
  { slug: "liability", pattern: /\bliabil/i },
  { slug: "privacy", pattern: /\bprivacy\b/i },
  { slug: "procurement", pattern: /procure|federal acquisition/i },
  { slug: "defense", pattern: /department of defense|national defense|\bmilitary\b/i },
  { slug: "data-centers", pattern: /data centers?/i },
  { slug: "energy", pattern: /\benergy\b|electric grid|electricity/i },
  { slug: "antitrust", pattern: /antitrust|competition policy/i },
  { slug: "evaluation-auditing", pattern: /\baudit|model evaluation|independent testing/i },
  { slug: "kids-safety", pattern: /\bminors?\b|\bchildren\b|kids online/i },
];

export type TopicTrend = {
  slug: string;
  name: string;
  filings: number;
  priorFilings: number;
  pct: number | null;
  series: number[];
};

export type Mover = {
  slug: string;
  name: string;
  amount: number;
  prior: number;
  delta: number;
  pct: number | null;
  comparable: boolean;
};

export type TrendBoard = {
  scope: ScopeId;
  window: TrendWindowId;
  periodId: string;
  priorId: string | null;
  currentPeriodIds: string[];
  priorPeriodIds: string[];
  currentLabel: string;
  priorLabel: string | null;
  windowsComplete: boolean;
  amount: number;
  priorAmount: number;
  amountPct: number | null;
  clients: number;
  priorClients: number;
  newClients: number;
  filings: number;
  priorFilings: number;
  series: { periodId: string; label: string; amount: number; clients: number }[];
  topics: TopicTrend[];
  movers: Mover[];
  tiles: Mover[];
};

function pctChange(current: number, prior: number): number | null {
  if (prior <= 0) return null;
  return ((current - prior) / prior) * 100;
}

function periodIdsForWindow(window: TrendWindowId): { current: string[]; prior: string[]; complete: boolean } {
  const ids = snapshot.periods.map((period) => period.id);
  const latest = snapshot.latestPeriodId;
  if (window === "yoy") {
    const prior = yoyPeriodId(latest);
    return { current: [latest], prior: prior ? [prior] : [], complete: Boolean(prior) };
  }
  if (window === "trailing4") {
    const current = ids.slice(-4);
    const prior = ids.slice(-8, -4);
    return { current, prior, complete: current.length === 4 && prior.length === 4 };
  }
  const prior = previousPeriodId(latest);
  return { current: [latest], prior: prior ? [prior] : [], complete: Boolean(prior) };
}

function windowLabel(periodIds: string[]): string | null {
  if (periodIds.length === 0) return null;
  if (periodIds.length === 1) {
    return snapshot.periods.find((period) => period.id === periodIds[0])?.label ?? periodIds[0];
  }
  const first = snapshot.periods.find((period) => period.id === periodIds[0])?.label ?? periodIds[0];
  const last = snapshot.periods.find((period) => period.id === periodIds[periodIds.length - 1])?.label ?? periodIds[periodIds.length - 1];
  return `${first}–${last}`;
}

function sumPeriodAmounts(periodIds: string[], scope: ScopeId): number {
  return periodIds.reduce((sum, periodId) => sum + (totalsForScope(scope).find((row) => row.periodId === periodId)?.amount ?? 0), 0);
}

function filingsInPeriods(periodIds: string[], scope: ScopeId): number {
  return periodIds.reduce((sum, periodId) => sum + filingsForPeriod(periodId, scope).length, 0);
}

function uniqueClients(periodIds: string[], scope: ScopeId): number {
  const slugs = new Set<string>();
  for (const company of companiesInScope(scope)) {
    if (periodIds.some((periodId) => (company.byPeriod[periodId]?.amount ?? 0) > 0)) slugs.add(company.slug);
  }
  return slugs.size;
}

function windowAmount(company: { byPeriod: Record<string, { amount: number } | undefined> }, periodIds: string[]): number {
  return periodIds.reduce((sum, periodId) => sum + (company.byPeriod[periodId]?.amount ?? 0), 0);
}

function windowsComparable(
  company: { byPeriod: Record<string, { amount: number; basis: "income" | "expenses" } | undefined> },
  currentIds: string[],
  priorIds: string[],
  complete: boolean,
): boolean {
  if (!complete || currentIds.length !== priorIds.length || priorIds.length === 0) return false;
  if (currentIds.length === 1) {
    return periodsComparable(company.byPeriod[priorIds[0]], company.byPeriod[currentIds[0]]);
  }
  if (!(windowAmount(company, priorIds) > 0)) return false;
  for (let index = 0; index < currentIds.length; index += 1) {
    const now = company.byPeriod[currentIds[index]];
    const before = company.byPeriod[priorIds[index]];
    if (!now && !before) continue;
    if (!now || !before || now.basis !== before.basis) return false;
  }
  return true;
}

export function topicTrends(scope: ScopeId, periodId: string, window: TrendWindowId = "qoq"): TopicTrend[] {
  const spans = periodIdsForWindow(window);
  const names = new Map(issues.map((issue) => [issue.slug, issue.name]));
  return TOPIC_PATTERNS.map(({ slug, pattern }) => {
    const series = snapshot.periods.map((period) =>
      filingsForPeriod(period.id, scope).filter((filing) => pattern.test(filing.excerpt || "")).length,
    );
    const countFor = (periodIds: string[]) =>
      periodIds.reduce((sum, id) => {
        const index = snapshot.periods.findIndex((period) => period.id === id);
        return sum + (series[index] ?? 0);
      }, 0);
    const filings = countFor(spans.current);
    const priorFilings = countFor(spans.prior);
    return {
      slug,
      name: names.get(slug) ?? slug,
      filings,
      priorFilings,
      pct: spans.complete && spans.prior.length ? pctChange(filings, priorFilings) : null,
      series,
    };
  }).sort((a, b) => b.filings - a.filings || a.name.localeCompare(b.name));
}

export function trendBoard(scope: ScopeId, window: TrendWindowId = "qoq"): TrendBoard {
  const spans = periodIdsForWindow(window);
  const periodId = spans.current[spans.current.length - 1] ?? snapshot.latestPeriodId;
  const priorId = spans.prior[spans.prior.length - 1] ?? null;
  const totals = totalsForScope(scope);
  const current = totals.find((row) => row.periodId === periodId);
  const prior = priorId ? totals.find((row) => row.periodId === priorId) : undefined;
  const companies = companiesInScope(scope);
  const amount = window === "qoq" ? (current?.amount ?? 0) : sumPeriodAmounts(spans.current, scope);
  const priorAmount = window === "qoq" ? (prior?.amount ?? 0) : sumPeriodAmounts(spans.prior, scope);

  const movers: Mover[] = companies
    .map((company) => {
      const currentAmount = windowAmount(company, spans.current);
      const previousAmount = windowAmount(company, spans.prior);
      const comparable = windowsComparable(company, spans.current, spans.prior, spans.complete);
      return {
        slug: company.slug,
        name: company.name,
        amount: currentAmount,
        prior: previousAmount,
        delta: currentAmount - previousAmount,
        pct: comparable ? pctChange(currentAmount, previousAmount) : null,
        comparable,
      };
    })
    .filter((row) => row.amount > 0 || row.prior > 0);

  const tiles = [...movers].sort((a, b) => b.amount - a.amount).slice(0, 18);
  const clients = window === "qoq" ? (current?.clientCount ?? 0) : uniqueClients(spans.current, scope);
  const priorClients = window === "qoq" ? (prior?.clientCount ?? 0) : uniqueClients(spans.prior, scope);
  const newClients =
    window === "qoq"
      ? (current?.newClientCount ?? 0)
      : companies.filter((company) => windowAmount(company, spans.current) > 0 && windowAmount(company, spans.prior) === 0).length;

  return {
    scope,
    window,
    periodId,
    priorId,
    currentPeriodIds: spans.current,
    priorPeriodIds: spans.prior,
    currentLabel: windowLabel(spans.current) ?? periodId,
    priorLabel: windowLabel(spans.prior),
    windowsComplete: spans.complete,
    amount,
    priorAmount,
    amountPct: spans.complete && priorAmount > 0 ? pctChange(amount, priorAmount) : null,
    clients,
    priorClients,
    newClients,
    filings: window === "qoq" ? filingsForPeriod(periodId, scope).length : filingsInPeriods(spans.current, scope),
    priorFilings: window === "qoq" ? (priorId ? filingsForPeriod(priorId, scope).length : 0) : filingsInPeriods(spans.prior, scope),
    series: snapshot.periods.map((period) => {
      const row = totals.find((item) => item.periodId === period.id);
      return { periodId: period.id, label: period.label, amount: row?.amount ?? 0, clients: row?.clientCount ?? 0 };
    }),
    topics: topicTrends(scope, periodId, window),
    movers,
    tiles,
  };
}

export function billIntroductions(): { month: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const bill of bills) {
    if (bill.vehicle || !bill.introduced) continue;
    const month = bill.introduced.slice(0, 7);
    counts.set(month, (counts.get(month) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([month, count]) => ({ month, count }));
}

export function campaignPulse() {
  const totals = networkTotals();
  const races = new Set(fec.independentExpenditures.map((item) => item.candidateId ?? item.candidate));
  return {
    itemized: totals.itemized,
    support: totals.support,
    oppose: totals.oppose,
    races: races.size,
    committees: fec.superPacs.length,
  };
}

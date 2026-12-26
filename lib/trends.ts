import { bills } from "@/lib/congress";
import { isStandaloneBill } from "@/lib/dashboard";
import { fec, networkTotals } from "@/lib/fec";
import { issues } from "@/lib/evidence";
import { periodsComparable } from "@/lib/comparability";
import { directoryCompanies, directoryPeriods, hasReportedAmount, matchesChamber, type Chamber, type DirectoryScope } from "@/lib/directory";
import {
  filingsForPeriod,
  periodLabel,
  previousPeriodId,
  snapshot,
  yoyPeriodId,
  type CompanyProfile,
} from "@/lib/snapshot";

export type TrendWindowId = "qoq" | "yoy" | "trailing4" | "all";

export const TREND_WINDOWS: { id: TrendWindowId; label: string }[] = [
  { id: "qoq", label: "Quarter vs prior quarter" },
  { id: "yoy", label: "Quarter vs a year earlier" },
  { id: "trailing4", label: "Last 4 quarters" },
  { id: "all", label: "Since Q1 2025" },
];

export function resolveTrendWindow(value?: string): TrendWindowId {
  if (value === "all" || value === "yoy" || value === "trailing4") return value;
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

function periodIdsForWindow(window: TrendWindowId, end: string) {
  const current = directoryPeriods(end, window).map((period) => period.id);
  const before = window === "yoy" ? yoyPeriodId(end) : previousPeriodId(current[0]);
  const prior = before ? directoryPeriods(before, window).map((period) => period.id) : [];
  return { current, prior, complete: current.length > 0 && current.length === prior.length };
}

function windowLabel(periodIds: string[]) {
  if (!periodIds.length) return null;
  const first = periodLabel(periodIds[0]);
  return periodIds.length === 1 ? first : `${first} – ${periodLabel(periodIds[periodIds.length - 1])}`;
}

function pctChange(current: number, prior: number) {
  return prior > 0 ? ((current - prior) / prior) * 100 : null;
}

function matchingEntry(company: CompanyProfile, id: string, chamber: Chamber) {
  const entry = company.byPeriod[id];
  return entry && matchesChamber(entry, chamber) ? entry : undefined;
}

function trendFilings(periodId: string, scope: DirectoryScope, chamber: Chamber) {
  const filings = scope === "tech-association"
    ? snapshot.filings.filter((filing) => filing.periodId === periodId && filing.orgType === scope)
    : filingsForPeriod(periodId, scope);
  return filings.filter((filing) => matchesChamber(filing, chamber));
}

export function topicTrends(scope: DirectoryScope, end: string, window: TrendWindowId = "qoq", chamber: Chamber = "any") {
  const spans = periodIdsForWindow(window, end);
  const names = new Map(issues.map((issue) => [issue.slug, issue.name]));
  const filings = directoryPeriods(end, "all").map((period) => ({
    id: period.id,
    records: trendFilings(period.id, scope, chamber),
  }));
  return TOPIC_PATTERNS.map(({ slug, pattern }) => {
    const series = filings.map(({ records }) => records.filter((item) => pattern.test(item.excerpt)).length);
    const count = (ids: string[]) => filings.reduce(
      (sum, item, index) => sum + (ids.includes(item.id) ? series[index] : 0), 0,
    );
    const now = count(spans.current);
    const prior = count(spans.prior);
    return {
      slug,
      name: names.get(slug) ?? slug,
      filings: now,
      priorFilings: prior,
      pct: spans.complete ? pctChange(now, prior) : null,
      series,
    };
  }).sort((a, b) => b.filings - a.filings || a.name.localeCompare(b.name));
}

export function trendBoard(
  scope: DirectoryScope,
  window: TrendWindowId = "qoq",
  periodId = snapshot.latestPeriodId,
  chamber: Chamber = "any",
) {
  const spans = periodIdsForWindow(window, periodId);
  const companies = directoryCompanies(scope);
  const history = directoryPeriods(periodId, "all");
  const series = history.map((period) => {
    const entries = companies.map((company) => matchingEntry(company, period.id, chamber));
    return {
      periodId: period.id,
      label: period.label,
      amount: entries.reduce((sum, entry) => sum + (entry?.amount ?? 0), 0),
      clients: entries.filter((entry) => entry && entry.amount > 0).length,
      filings: trendFilings(period.id, scope, chamber).length,
    };
  });
  const movers = companies.flatMap((company) => {
    const now = spans.current.map((id) => matchingEntry(company, id, chamber));
    if (!now.some(Boolean)) return [];
    const before = spans.prior.map((id) => matchingEntry(company, id, chamber));
    const amount = now.reduce((sum, entry) => sum + (entry?.amount ?? 0), 0);
    const prior = before.reduce((sum, entry) => sum + (entry?.amount ?? 0), 0);
    // Compare only complete windows with a like-for-like basis in every pair.
    const reported = now.some((entry, i) => entry && hasReportedAmount(company.slug, spans.current[i]));
    const comparable = spans.complete && now.every((entry, i) =>
      periodsComparable(before[i], entry) && hasReportedAmount(company.slug, spans.current[i]));
    return [{
      slug: company.slug,
      name: company.name,
      amount,
      reported,
      prior,
      delta: comparable ? amount - prior : null,
      pct: comparable ? pctChange(amount, prior) : null,
      comparable,
    }];
  });
  const total = (ids: string[], field: "amount" | "filings") => series.reduce(
    (sum, point) => sum + (ids.includes(point.periodId) ? point[field] : 0), 0,
  );
  const amount = total(spans.current, "amount");
  const priorAmount = total(spans.prior, "amount");

  return {
    scope,
    window,
    periodId,
    priorId: spans.prior[spans.prior.length - 1] ?? null,
    currentPeriodIds: spans.current,
    priorPeriodIds: spans.prior,
    currentLabel: windowLabel(spans.current) ?? periodLabel(periodId),
    priorLabel: windowLabel(spans.prior),
    windowsComplete: spans.complete,
    amount,
    priorAmount,
    amountPct: spans.complete ? pctChange(amount, priorAmount) : null,
    clients: movers.filter((row) => row.amount > 0).length,
    filings: total(spans.current, "filings"),
    priorFilings: total(spans.prior, "filings"),
    series,
    topics: topicTrends(scope, periodId, window, chamber),
    movers,
  };
}

export type TrendBoard = ReturnType<typeof trendBoard>;
export type Mover = TrendBoard["movers"][number];
export type TopicTrend = TrendBoard["topics"][number];

export function billIntroductions(): { month: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const bill of bills) {
    if (!isStandaloneBill(bill) || !bill.introduced) continue;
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

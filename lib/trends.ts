import { bills } from "@/lib/congress";
import { fec, networkTotals } from "@/lib/fec";
import { issues } from "@/lib/evidence";
import {
  companiesInScope,
  filingsForPeriod,
  previousPeriodId,
  snapshot,
  totalsForScope,
  type ScopeId,
} from "@/lib/snapshot";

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
  periodId: string;
  priorId: string | null;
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

export function topicTrends(scope: ScopeId, periodId: string): TopicTrend[] {
  const priorId = previousPeriodId(periodId);
  const names = new Map(issues.map((issue) => [issue.slug, issue.name]));
  return TOPIC_PATTERNS.map(({ slug, pattern }) => {
    const series = snapshot.periods.map((period) =>
      filingsForPeriod(period.id, scope).filter((filing) => pattern.test(filing.excerpt || "")).length,
    );
    const index = snapshot.periods.findIndex((period) => period.id === periodId);
    const filings = series[index] ?? 0;
    const priorFilings = priorId ? (series[index - 1] ?? 0) : 0;
    return {
      slug,
      name: names.get(slug) ?? slug,
      filings,
      priorFilings,
      pct: priorId ? pctChange(filings, priorFilings) : null,
      series,
    };
  }).sort((a, b) => b.filings - a.filings || a.name.localeCompare(b.name));
}

export function trendBoard(scope: ScopeId): TrendBoard {
  const periodId = snapshot.latestPeriodId;
  const priorId = previousPeriodId(periodId);
  const totals = totalsForScope(scope);
  const current = totals.find((row) => row.periodId === periodId);
  const prior = priorId ? totals.find((row) => row.periodId === priorId) : undefined;
  const companies = companiesInScope(scope);

  const movers: Mover[] = companies
    .map((company) => {
      const now = company.byPeriod[periodId];
      const before = priorId ? company.byPeriod[priorId] : undefined;
      const amount = now?.amount ?? 0;
      const priorAmount = before?.amount ?? 0;
      const comparable = Boolean(now && before && now.basis === before.basis && priorAmount > 0);
      return {
        slug: company.slug,
        name: company.name,
        amount,
        prior: priorAmount,
        delta: amount - priorAmount,
        pct: comparable ? pctChange(amount, priorAmount) : null,
        comparable,
      };
    })
    .filter((row) => row.amount > 0 || row.prior > 0);

  const tiles = [...movers].sort((a, b) => b.amount - a.amount).slice(0, 18);

  return {
    scope,
    periodId,
    priorId,
    amount: current?.amount ?? 0,
    priorAmount: prior?.amount ?? 0,
    amountPct: prior ? pctChange(current?.amount ?? 0, prior.amount) : null,
    clients: current?.clientCount ?? 0,
    priorClients: prior?.clientCount ?? 0,
    newClients: current?.newClientCount ?? 0,
    filings: filingsForPeriod(periodId, scope).length,
    priorFilings: priorId ? filingsForPeriod(priorId, scope).length : 0,
    series: snapshot.periods.map((period) => {
      const row = totals.find((item) => item.periodId === period.id);
      return { periodId: period.id, label: period.label, amount: row?.amount ?? 0, clients: row?.clientCount ?? 0 };
    }),
    topics: topicTrends(scope, periodId),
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

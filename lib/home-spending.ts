import { comparableGrowthPct } from "@/lib/comparability";
import { billBySlug } from "@/lib/congress";
import type { quarterOverview } from "@/lib/developments";
import { directoryPeriods, hasReportedAmount, matchesChamber, type DirectoryRow } from "@/lib/directory";
import { billsByFilingGroup } from "@/lib/filing-bills";
import { filingsForCompany, snapshot } from "@/lib/snapshot";

const profiles = new Map(snapshot.companies.map(company => [company.slug, company]));

export type HomeSpender = {
  slug: string;
  name: string;
  rank: number | null;
  amount: number | null;
  measures: number;
  bills: number;
  /** A comparison of reported expenses requires in-house figures throughout. */
  expensesOnly: boolean;
  history: (number | null)[];
  /** Start a new line at each index where the reporting basis changed. */
  breaks: number[];
  pct: number | null;
  delta: number | null;
};

function reportedQuarter(slug: string, id: string) {
  const entry = profiles.get(slug)?.byPeriod[id];
  return entry && matchesChamber(entry, "congress") && hasReportedAmount(slug, id) ? entry : undefined;
}

/** Rank and amount follow the selected window. Changes always compare its final quarter to the preceding one. */
export function homeSpending(overview: ReturnType<typeof quarterOverview>) {
  const { period, rows, leaders, featured } = overview;
  const periods = directoryPeriods(period, "all").slice(-8).map(({ id, label }) => ({ id, label }));
  const prior = periods.at(-2)?.id ?? null;
  const selected = new Set(directoryPeriods(period, overview.window).map(p => p.id));

  function change(slug: string) {
    const before = prior ? reportedQuarter(slug, prior) : undefined;
    const now = reportedQuarter(slug, period);
    const pct = comparableGrowthPct(before, now);
    if (!before || !now || pct === null) return null;
    return { pct, delta: now.amount - before.amount, latest: now.amount };
  }

  // Only build histories for the handful of rows that reach the page.
  function spender(item: DirectoryRow | (typeof featured)[number]): HomeSpender {
    const { slug, name } = item;
    const row = "row" in item ? item.row : item;
    const comparison = change(slug);
    const entries = periods.map(({ id }) => reportedQuarter(slug, id));
    const filings = filingsForCompany(slug).filter(f => selected.has(f.periodId) && matchesChamber(f, "congress"));
    const measures = billsByFilingGroup(filings);
    const bills = [...measures.keys()].filter(slug => {
      const type = billBySlug(slug)?.type;
      return type === "hr" || type === "s";
    });
    return {
      slug, name,
      rank: row?.rank ?? null,
      amount: row?.reported ? row.amount : null,
      measures: measures.size,
      bills: bills.length,
      expensesOnly: [...selected].every(id => reportedQuarter(slug, id)?.basis === "expenses"),
      history: entries.map(entry => entry?.amount ?? null),
      breaks: entries.flatMap((entry, index) => {
        const previous = entries[index - 1];
        return previous && entry && previous.basis !== entry.basis ? [index] : [];
      }),
      pct: comparison?.pct ?? null,
      delta: comparison?.delta ?? null,
    };
  }

  // Break ties with quarterly spend and name so switching windows leaves the same movers in place.
  const movers = rows.flatMap(row => {
    const comparison = change(row.slug);
    return comparison?.delta ? [{ row, ...comparison }] : [];
  }).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)
    || b.latest - a.latest || a.row.name.localeCompare(b.row.name));
  const top = new Set(leaders.map(row => row.slug));

  return {
    periods, prior,
    leaders: leaders.map(spender),
    featured: featured.filter(item => !top.has(item.slug)).map(spender),
    increases: movers.filter(item => item.delta > 0).slice(0, 5).map(({ row }) => spender(row)),
    decreases: movers.filter(item => item.delta < 0).slice(0, 5).map(({ row }) => spender(row)),
  };
}

export type HomeSpending = ReturnType<typeof homeSpending>;

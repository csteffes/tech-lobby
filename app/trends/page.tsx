import { congressLabel } from "@/lib/congress";
import Link from "next/link";
import { Suspense } from "react";
import { CompanyIdentity } from "@/components/company-logo";
import { CompanyTrendsChart } from "@/components/company-trends-chart";
import { Delta } from "@/components/delta";
import { LoadingState } from "@/components/loading-state";
import { QuarterChart } from "@/components/quarter-chart";
import { companyGrowthPct } from "@/lib/comparability";
import { directoryPeriods, hasReportedAmount, matchesChamber, resolveChamber } from "@/lib/directory";
import { formatRankedMoney } from "@/lib/format";
import { TrendExplorer } from "@/components/trend-explorer";
import { trendExplorer } from "@/lib/trend-explorer";
import { signedChange } from "@/lib/trend-map";
import { withQuery } from "@/lib/query";
import { companyBySlug, previousPeriodId, resolvePeriod, resolveScope, snapshot } from "@/lib/snapshot";
import { billIntroductions, resolveTrendWindow, TREND_WINDOWS, trendBoard } from "@/lib/trends";
import { MAJOR_AI_COMPANIES } from "@/lib/watchlist";

export const metadata = {
  title: "Trends · Lobbied",
  description: "Explore quarterly lobbying totals and compare the bills that organizations name in federal filings mentioning AI.",
};

type Props = { searchParams: Promise<{ period?: string; scope?: string; chamber?: string; window?: string }> };

export default function TrendsPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<LoadingState label="Loading trends…" />}>
      <TrendsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function TrendsContent({ searchParams }: Props) {
  const params = await searchParams;
  const period = resolvePeriod(params.period);
  const scope = params.scope === "tech-association" ? params.scope : resolveScope(params.scope);
  const chamber = resolveChamber(params.chamber);
  const history = directoryPeriods(period, "all");
  const requested = resolveTrendWindow(params.window);
  const window = requested === "trailing4" && history.length < 4 ? "qoq" : requested;
  const board = trendBoard(scope, window, period, chamber);
  const context = { period, scope, chamber, window: window === "trailing4" || window === "all" ? window : undefined };
  const periods = snapshot.periods.map(({id, label}) => ({id, label, trailing: directoryPeriods(id, "trailing4").length === 4}));
  const windows = TREND_WINDOWS.filter(item => item.id !== "trailing4" || history.length >= 4);
  const { amount, amountPct, currentLabel, priorLabel, windowsComplete, filings, priorFilings, series } = board;
  const eligible = board.movers.filter((row) => row.comparable && row.prior >= 100_000);
  const risers = eligible.filter((row) => (row.pct ?? 0) > 0).sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0)).slice(0, 5);
  const fallers = eligible.filter((row) => (row.pct ?? 0) < 0).sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0)).slice(0, 5);
  const maxTopic = Math.max(...board.topics.map((topic) => topic.filings), 1);
  const majorCompanies = scope === "tech-association" ? [] : MAJOR_AI_COMPANIES.flatMap((item) => {
    const company = companyBySlug(item.slug);
    if (!company) return [];
    return [{
      ...item,
      points: history.map(({ id, label }) => {
        const entry = company.byPeriod[id];
        const priorId = previousPeriodId(id);
        const prior = priorId ? company.byPeriod[priorId] : undefined;
        const reported = Boolean(entry && matchesChamber(entry, chamber) && hasReportedAmount(item.slug, id));
        return {
          periodId: id,
          label,
          amount: reported ? entry.amount : 0,
          reported,
          qoqPct: reported && prior && matchesChamber(prior, chamber) ? companyGrowthPct(company, priorId, id) : null,
        };
      }),
    }];
  });

  const [year, quarter] = period.split("-q");
  const cutoff = `${year}-${String(Number(quarter) * 3).padStart(2, "0")}`;
  const months = billIntroductions().filter((month) => month.month <= cutoff);
  const maxMonth = Math.max(...months.map((item) => item.count), 1);

  return (
    <main className="page-shell gap-8">
      <TrendExplorer
        board={{ periodId: period, scope, window, amount, amountPct, currentLabel, priorLabel, windowsComplete, filings, priorFilings, series }}
        data={trendExplorer(board, chamber)}
        periods={periods}
        windows={windows}
        chamber={chamber}
      />

      <details className="border-t pt-4">
        <summary className="cursor-pointer font-semibold">Quarterly totals and company history</summary>
        <div className="mt-5 grid min-w-0 items-start gap-7 lg:grid-cols-2">
          <QuarterChart board={board} chamber={chamber} />
          {majorCompanies.length > 0 && (
            <div id="companies" className="min-w-0 space-y-3">
              <h2 className="font-heading text-2xl font-extrabold">Major AI companies over time</h2>
              <p className="text-sm text-muted-foreground">Choose a company to highlight its line. Gaps mean no matching filing.</p>
              <CompanyTrendsChart
                key={`${period}-${scope}-${chamber}`}
                periods={history}
                series={majorCompanies}
                selectedPeriodId={period}
                chamber={chamber}
                scope={scope}
              />
            </div>
          )}
        </div>
      </details>

      {board.windowsComplete && (risers.length || fallers.length) ? (
        <details className="space-y-3 border-t pt-4">
          <summary className="cursor-pointer font-semibold">Largest percentage changes</summary>
          <p className="text-sm text-muted-foreground">
            {board.currentLabel} vs {board.priorLabel} · Comparable reports with at least $100K in the earlier period.
          </p>
          <div className="grid gap-5 sm:grid-cols-2 sm:gap-10">
            {[{ title: "Increases", rows: risers }, { title: "Decreases", rows: fallers }].map(({ title, rows }) => (
              <div key={title}>
                <h3 className="border-b pb-2 text-sm font-semibold">{title}</h3>
                <ol className="divide-y">
                  {rows.map((row) => (
                    <li key={row.slug} className="flex items-center justify-between gap-2 py-2 text-sm">
                      <CompanyIdentity slug={row.slug} name={row.name} href={withQuery(`/companies/${row.slug}`, context)} nameClassName="[overflow-wrap:anywhere]" />
                      <span className="shrink-0">{formatRankedMoney(row.amount)} · {row.pct == null ? "—" : signedChange(row.pct, true)}</span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </details>
      ) : null}

      <details className="space-y-3 border-t pt-4">
        <summary className="cursor-pointer font-semibold">Topics in filings</summary>
        <p className="text-sm text-muted-foreground">
          A filing can mention several topics. Counts reflect matching terms in the available excerpts.
          {board.windowsComplete ? " Percentages require at least eight earlier filings." : ""}
        </p>
        <ol className="grid gap-x-10 md:grid-cols-2">
          {board.topics.map((topic) => (
            <li key={topic.slug} className="grid grid-cols-[minmax(0,5fr)_minmax(0,3fr)_5.5rem] items-center gap-2 border-b py-2 text-sm">
              <span>{topic.name}</span>
              <div className="bg-muted" aria-hidden>
                <div className="h-2 bg-primary/70" style={{ width: `${(topic.filings / maxTopic) * 100}%` }} />
              </div>
              <span className="text-right">
                {topic.filings} {board.windowsComplete ? <Delta pct={topic.priorFilings >= 8 ? topic.pct : null} /> : null}
              </span>
            </li>
          ))}
        </ol>
      </details>

      <details className="border-t pt-4">
        <summary className="cursor-pointer font-semibold">AI bills introduced by month</summary>
        <p className="mt-2 text-sm text-muted-foreground">
          {congressLabel} through {cutoff}. Excludes large defense and budget bills tracked only for AI text.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:grid-cols-3">
          {months.map(({ month, count }) => (
            <div key={month} className="grid grid-cols-[auto_1fr_2ch] items-center gap-2">
              <span>{month}</span>
              <span className="h-2 bg-primary/60" style={{ width: `${(count / maxMonth) * 100}%` }} />
              <span>{count}</span>
            </div>
          ))}
        </div>
      </details>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-primary">
        <Link href="/method" className="hover:underline">How we count</Link>
        <Link href="/money" className="hover:underline">Campaign spending</Link>
      </div>
    </main>
  );
}

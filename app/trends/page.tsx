import { Suspense } from "react";
import { CompanyLogo } from "@/components/company-logo";
import { ScopeNav } from "@/components/scope-nav";
import { TrendBars } from "@/components/trend-bars";
import { TrendsTable } from "@/components/trends-table";
import { Delta } from "@/components/delta";
import { LoadingState } from "@/components/loading-state";
import { PageHeading, Stat } from "@/components/ui-bits";
import { formatCompactMoney, scopeLabel } from "@/lib/format";
import { trendsFilingCount } from "@/lib/counts";
import { resolveScope, snapshot } from "@/lib/snapshot";
import { scopeParam, withQuery } from "@/lib/query";
import { billIntroductions, campaignPulse, resolveTrendWindow, TREND_WINDOWS, trendBoard } from "@/lib/trends";
import { ScrollRow } from "@/components/scroll-row";
import Link from "next/link";

export const metadata = {
  title: "Trends · Lobbied",
  description: "What moved in AI lobbying, bill introductions, filing topics, and campaign spending.",
};

function Change({ pct, empty = "No prior quarter" }: { pct: number | null; empty?: string }) {
  return <Delta pct={pct} empty={empty} />;
}

export default function TrendsPage({ searchParams }: { searchParams: Promise<{ scope?: string; window?: string }> }) {
  return (
    <Suspense fallback={<LoadingState label="Loading trends…" />}>
      <TrendsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function TrendsContent({ searchParams }: { searchParams: Promise<{ scope?: string; window?: string }> }) {
  const params = await searchParams;
  const scope = resolveScope(params.scope);
  const windowId = resolveTrendWindow(params.window);
  const board = trendBoard(scope, windowId);
  const filingCount = trendsFilingCount(board.periodId, scope);
  const latest = board.currentLabel;
  const prior = board.priorLabel;
  const months = billIntroductions();
  const maxMonth = Math.max(...months.map((item) => item.count), 1);
  const campaign = campaignPulse();
  const risers = board.movers
    .filter((row) => row.comparable && row.prior >= 100_000 && (row.pct ?? 0) > 0)
    .sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0))
    .slice(0, 6);
  const fallers = board.movers
    .filter((row) => row.comparable && row.prior >= 100_000 && (row.pct ?? 0) < 0)
    .sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0))
    .slice(0, 6);
  const maxTopic = Math.max(...board.topics.map((topic) => topic.filings), 1);
  const tileTotal = board.tiles.reduce((sum, tile) => sum + tile.amount, 0) || 1;
  const changeEmpty = board.windowsComplete ? "No prior quarter" : "Incomplete window";

  return (
    <main className="page-shell gap-8">
      <PageHeading eyebrow={`${latest} compared with ${prior ?? "the prior quarter"}`} title="What moved">
        Lobbying figures are each organization&apos;s all-issue total in quarters when its filings discuss AI.
        Topic counts are filings whose issue text mentions a phrase. They are not dollars, and one filing can
        mention several topics.
      </PageHeading>

      <div className="space-y-3">
        <ScopeNav
          scope={scope}
          basePath="/trends"
          extra={windowId === "qoq" ? undefined : { window: windowId }}
        />
        <ScrollRow wrap>
          {TREND_WINDOWS.map((option) => {
            const active = option.id === windowId;
            return (
              <Link
                key={option.id}
                href={withQuery("/trends", {
                  scope: scopeParam(scope),
                  window: option.id === "qoq" ? undefined : option.id,
                })}
                className={
                  active
                    ? "border-b-2 border-primary py-2 text-sm font-medium whitespace-nowrap text-foreground"
                    : "border-b-2 border-transparent py-2 text-sm font-medium whitespace-nowrap text-muted-foreground hover:text-foreground"
                }
              >
                {option.label}
              </Link>
            );
          })}
        </ScrollRow>
        {!board.windowsComplete ? (
          <p className="text-sm text-muted-foreground">
            This snapshot does not contain a full prior four-quarter window, so growth stays unmarked until both windows have four quarters.
          </p>
        ) : null}
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label={`${scopeLabel(scope)}, all AI filers`}
          value={formatCompactMoney(board.amount)}
          note={
            <>
              <Change pct={board.amountPct} empty={changeEmpty} /> · broader than the Congress-contact total
            </>
          }
        />
        <Stat
          label="Organizations filing"
          value={windowId === "trailing4" ? board.clients : filingCount.count}
          note={
            windowId === "qoq"
              ? `${filingCount.method} ${board.newClients} new this quarter.`
              : `${board.clients.toLocaleString()} organizations with a positive total in ${latest}. ${board.newClients} newly filing versus ${prior ?? "the prior window"}.`
          }
        />
        <Stat label="AI filings" value={board.filings} note={prior ? `${board.priorFilings} in ${prior}` : undefined} />
        <Stat
          label="Super PAC spending, itemized"
          value={formatCompactMoney(campaign.itemized)}
          note={`${campaign.races} candidates · 2025–2026 cycle`}
          href="/money"
        />
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="font-heading text-2xl font-extrabold">Where the lobbying total sits</h2>
          <p className="text-sm text-muted-foreground">
            Each tile is an organization. Its width follows the selected window&apos;s total. Color is the change from {prior ?? "the prior window"}, and only when the two windows can be compared.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {board.tiles.map((tile) => {
            const share = tile.amount / tileTotal;
            const tone = !tile.comparable
              ? "bg-muted"
              : (tile.pct ?? 0) > 2
                ? "bg-positive/10"
                : (tile.pct ?? 0) < -2
                  ? "bg-negative/10"
                  : "bg-muted/60";
            return (
              <Link
                key={tile.slug}
                href={`/companies/${tile.slug}`}
                className={`min-h-28 rounded-lg border p-3 ${tone}`}
                style={{ flexGrow: Math.max(share * 100, 8), flexBasis: `${Math.max(share * 100, 14)}%` }}
              >
                <CompanyLogo slug={tile.slug} name={tile.name} size="sm" />
                <p className="mt-2 text-sm font-semibold">{tile.name}</p>
                <p className="font-heading text-xl font-extrabold tabular-nums">{formatCompactMoney(tile.amount)}</p>
                <p className="text-xs">
                  <Change pct={tile.comparable ? tile.pct : null} empty={changeEmpty} />
                </p>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="min-w-0 space-y-3">
          <h2 className="font-heading text-2xl font-extrabold">Quarterly lobbying total</h2>
          <div className="overflow-x-auto">
            <div className="min-w-[28rem]">
              <TrendBars
                values={board.series.map((point) => ({ periodId: point.periodId, label: point.label, amount: point.amount }))}
                selectedPeriodId={board.periodId}
                showValues
              />
            </div>
          </div>
        </div>
        <div className="min-w-0 space-y-3">
          <h2 className="font-heading text-2xl font-extrabold">AI bills introduced</h2>
          <p className="text-sm text-muted-foreground">New AI bills in the 119th Congress, by month of introduction. Large defense and budget bills tracked for AI text are left out.</p>
          <div className="overflow-x-auto">
            <div className="flex h-44 min-w-[32rem] items-end gap-1">
              {months.map((item, index) => (
                <div key={item.month} className="flex h-full min-w-7 flex-1 flex-col items-center justify-end gap-1 lg:min-w-0">
                  <span className="text-[10px] tabular-nums text-muted-foreground">{item.count}</span>
                  <div className="w-full rounded-sm bg-primary" style={{ height: `${Math.max(4, (item.count / maxMonth) * 112)}px` }} />
                  <span
                    className={`h-3 text-[10px] whitespace-nowrap text-muted-foreground ${index === 0 ? "self-start" : index === months.length - 1 ? "self-end" : ""}`}
                  >
                    {index % 3 === 0 ? item.month.slice(2) : ""}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-heading text-2xl font-extrabold">Topics named in filings</h2>
        <p className="max-w-3xl text-sm text-muted-foreground">
          A filing counts for a topic when its specific-issue text matches that topic&apos;s phrases. The count is the number of filings, not spending. Bars show the seven quarters, oldest on the left.
        </p>
        <ul className="divide-y rounded-lg border">
          {board.topics.map((topic) => (
            <li key={topic.slug} className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_8rem_7rem] sm:items-center">
              <div>
                <p className="text-sm font-medium">{topic.name}</p>
                <div className="mt-1 h-2 rounded-full bg-muted">
                  <div className="h-2 rounded-full bg-primary" style={{ width: `${(topic.filings / maxTopic) * 100}%` }} />
                </div>
              </div>
              <div className="flex h-8 items-end gap-0.5" aria-hidden>
                {topic.series.map((value, index) => (
                  <span
                    key={index}
                    className="flex-1 rounded-sm bg-foreground/20"
                    style={{ height: `${(value / Math.max(...topic.series, 1)) * 100}%` }}
                  />
                ))}
              </div>
              <p className="text-sm tabular-nums sm:text-right">
                {topic.filings}{" "}
                {!board.windowsComplete ? (
                  <Change pct={null} empty={changeEmpty} />
                ) : topic.priorFilings >= 8 ? (
                  <Change pct={topic.pct} />
                ) : (
                  <span className="text-xs text-muted-foreground">too few</span>
                )}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <MoverList title="Largest increases" rows={risers} empty="No comparable increase among organizations that reported at least $100,000 in the prior window." changeEmpty={changeEmpty} />
        <MoverList title="Largest decreases" rows={fallers} empty="No comparable decrease among organizations that reported at least $100,000 in the prior window." changeEmpty={changeEmpty} />
      </section>

      <section className="space-y-3">
        <h2 className="font-heading text-2xl font-extrabold">Every organization in this view</h2>
        <TrendsTable rows={board.movers} amountLabel={windowId === "trailing4" ? "Last four quarters" : latest} />
      </section>

      <p className="max-w-3xl text-xs leading-5 text-muted-foreground">
        Snapshot retrieved {snapshot.retrievedAt ?? "with the current data file"}. A rise in an organization&apos;s total can come from any issue on the filing, not only AI.
        Campaign spending is independent expenditures reported to the FEC and is separate from lobbying.{" "}
        <Link href="/method" className="underline-offset-2 hover:underline">
          Method
        </Link>
      </p>
    </main>
  );
}

function MoverList({
  title,
  rows,
  empty,
  changeEmpty,
}: {
  title: string;
  rows: { slug: string; name: string; amount: number; pct: number | null }[];
  empty: string;
  changeEmpty: string;
}) {
  return (
    <div className="space-y-2">
      <h2 className="font-heading text-2xl font-extrabold">{title}</h2>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">{empty}</p> : null}
      <ol className="divide-y rounded-lg border">
        {rows.map((row, index) => (
          <li key={row.slug} className="flex items-center justify-between gap-3 px-3 py-2">
            <Link href={`/companies/${row.slug}`} className="flex min-w-0 items-center gap-2 text-sm font-medium hover:underline">
              <span className="w-4 text-xs text-muted-foreground">{index + 1}</span>
              <CompanyLogo slug={row.slug} name={row.name} size="sm" />
              <span className="truncate">{row.name}</span>
            </Link>
            <span className="shrink-0 text-sm tabular-nums">
              {formatCompactMoney(row.amount)} <Change pct={row.pct} empty={changeEmpty} />
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

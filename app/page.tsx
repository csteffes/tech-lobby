import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FilterSelect } from "@/components/filter-select";
import { HomeLeaderboard } from "@/components/home-leaderboard";
import { LoadingState } from "@/components/loading-state";
import { QuarterChart } from "@/components/quarter-chart";
import { quarterOverview } from "@/lib/developments";
import { issues } from "@/lib/evidence";
import { formatCompactMoney, formatMoney, formatRankedMoney, formatSignedPct, SCOPE_OPTIONS } from "@/lib/format";
import { scopeParam, withQuery } from "@/lib/query";
import { buildHref, resolvePeriod, resolveScope, snapshot } from "@/lib/snapshot";

const headline = "Who’s lobbying Congress on AI?";

export const metadata: Metadata = {
  title: `${headline} · Lobbied`,
  description: "See who lobbies Congress on AI, compare spending and read the original federal filings.",
  openGraph: {
    title: headline,
    siteName: "Lobbied",
    type: "website",
    url: "/",
  },
};

const groups = {
  "tech-company": "tech companies and venture firms",
  "tech-all": "tech companies, venture firms and trade groups",
  all: "organizations",
};

type Props = { searchParams: Promise<{ period?: string; scope?: string }> };

export default function HomePage({ searchParams }: Props) {
  return (
    <Suspense fallback={<LoadingState label="Loading quarterly totals…" />}>
      <HomeContent searchParams={searchParams} />
    </Suspense>
  );
}

async function HomeContent({ searchParams }: Props) {
  const params = await searchParams;
  const period = resolvePeriod(params.period);
  const scope = resolveScope(params.scope);
  const { amount, prior, points, pct, count, leaders, highlight } = quarterOverview(period, scope);
  const context = { period, scope: scopeParam(scope), chamber: "congress" };
  const change = highlight?.delta;
  const hasChange = change != null && change !== 0 && highlight.pct !== null;
  return (
    <main className="page-shell pt-5 pb-2 sm:pt-9">
      <div className="flex flex-wrap items-center justify-between gap-3.5">
        <h1 className="font-heading text-[30px] leading-[1.08] font-extrabold min-[696px]:text-[clamp(28px,3.9vw,42px)]">
          {headline}
        </h1>
        <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-2 max-[696px]:w-full">
          <FilterSelect
            compact label="Quarter" value={period}
            options={[...snapshot.periods].reverse().map(({ id, label }) => ({
              value: id, label, href: buildHref("/", { period: id, scope }),
            }))}
          />
          <FilterSelect
            compact label="Organizations" value={scope}
            options={SCOPE_OPTIONS.map(({ id, label }) => ({
              value: id, label, href: buildHref("/", { period, scope: id }),
            }))}
          />
        </div>
      </div>
      <p className="mt-2.5 mb-4 text-[13px] leading-relaxed text-muted-foreground sm:text-sm min-[831px]:mb-6" aria-live="polite">
        {count.toLocaleString("en-US")} {groups[scope]} reported contact with Congress in filings that mention AI.
      </p>
      <div className="grid gap-5 border-t py-[18px] min-[696px]:grid-cols-[1.45fr_1fr] min-[696px]:gap-x-[3%] min-[696px]:pt-6 min-[696px]:pb-5">
        <HomeLeaderboard rows={leaders} count={count} period={period} scope={scope} prior={prior} />
        <section aria-labelledby="total" className="flex min-w-0 flex-col border-t pt-[18px] min-[696px]:border-t-0 min-[696px]:border-l min-[696px]:pt-0 min-[696px]:pl-[6%] min-[831px]:pl-[8%]">
          <h2 id="total" className="home-heading">All-issue lobbying</h2>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-3.5 gap-y-1">
            <strong title={formatMoney(amount)} className="font-heading text-4xl leading-[1.08] font-extrabold tracking-[-0.055em] min-[831px]:text-[43px]">
              {formatCompactMoney(amount)}
            </strong>
            {pct !== null && <span className="text-[13px] text-muted-foreground">{formatSignedPct(pct)} vs prior quarter</span>}
          </div>
          <QuarterChart points={points} period={period} scope={scope} />
          <p className="mb-3 text-[13px] leading-normal text-muted-foreground">
            Federal filings combine spending across all issues. They don’t break out AI spending.
          </p>
          <div className="mt-auto flex flex-wrap gap-4">
            <Link className="home-link" href={buildHref("/method", { period, scope })}>How we count</Link>
            <Link className="home-link" href={withQuery("/filings", context)}>View filings ↗</Link>
          </div>
        </section>
      </div>
      {highlight && (
        <section aria-live="polite" className="flex flex-wrap items-baseline gap-x-6 gap-y-2 bg-[#f0f5ff] p-4 sm:px-5 sm:py-[17px]">
          <h2 className="text-xs font-semibold tracking-[0.04em] text-primary uppercase">
            {hasChange ? `What changed in Q${period.slice(-1)}` : prior ? "Top spender" : "First quarter tracked"}
          </h2>
          <Link className="font-semibold tracking-[-0.01em] underline-offset-3 hover:underline" href={withQuery(`/companies/${highlight.slug}`, context)}>
            {hasChange
              ? `${highlight.name}’s all-issue lobbying ${change > 0 ? "rose" : "fell"} ${Math.round(Math.abs(highlight.pct!))}%, from ${formatRankedMoney(highlight.amount - change)} to ${formatRankedMoney(highlight.amount)}.`
              : `${highlight.name} led the ranking at ${formatRankedMoney(highlight.amount)}.`} ↗
          </Link>
        </section>
      )}
      <nav aria-label="Explore more" className="mt-5 flex flex-wrap gap-x-6 gap-y-3">
        <Link className="home-link" href="/feed">Activity feed</Link>
        <Link className="home-link" href="/compare">Compare positions on {issues.length} issues</Link>
        <Link className="home-link" href={withQuery("/trends", { ...context, scope }) + "#companies"}>Company trends</Link>
      </nav>
    </main>
  );
}

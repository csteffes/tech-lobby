import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { WeeklyBrief } from "@/components/weekly-brief";
import { HomeBills } from "@/components/home-bills";
import { HomePac } from "@/components/home-pac";
import { ExactValue } from "@/components/exact-value";
import { HomeFilters } from "@/components/home-filters";
import { HomeLeaderboard } from "@/components/home-leaderboard";
import { LoadingState } from "@/components/loading-state";
import { LobbyingMapLink, LobbyingMapPreview } from "@/components/lobbying-map-preview";
import { QuarterChart } from "@/components/quarter-chart";
import { quarterOverview } from "@/lib/developments";
import { issues } from "@/lib/evidence";
import { formatCompactMoney, formatMoney, formatSignedPct } from "@/lib/format";
import { homeSpending } from "@/lib/home-spending";
import { getLobbyingMap } from "@/lib/lobbying-map";
import { scopeParam, withQuery } from "@/lib/query";
import { siteShareMetadata } from "@/lib/site-preview";
import { periodLabel, resolvePeriod, resolveScope } from "@/lib/snapshot";

const headline = "Who’s lobbying Congress on AI?";

export const metadata: Metadata = {
  title: `${headline} · Lobbied`,
  description: "Compare lobbying trends, track new AI bills and check company ties to bill sponsors against federal records.",
  ...siteShareMetadata("/"),
};

const groups = {
  "tech-company": "tech companies and venture firms",
  all: "organizations",
};

type Props = { searchParams: Promise<{ period?: string; scope?: string; window?: string }> };

export default function HomePage({ searchParams }: Props) {
  return (
    <Suspense fallback={<LoadingState label="Loading quarterly totals…" />}>
      <HomeContent searchParams={searchParams} />
    </Suspense>
  );
}

async function HomeContent({ searchParams }: Props) {
  const params = await searchParams;
  const scope = resolveScope(params.scope);
  // Saved links to the former third option still open that exact ranking.
  if (scope === "tech-all") {
    redirect(withQuery("/companies", { period: resolvePeriod(params.period), scope, chamber: "congress" }));
  }
  const overview = quarterOverview(params.period, scope, params.window);
  const { period, window, amount, prior, pct, points, count, range } = overview;
  const context = { period, scope: scopeParam(scope), chamber: "congress", window: window === "quarter" ? undefined : window };
  const map = scope === "tech-company" ? getLobbyingMap(period) : null;
  return (
    <main className="page-shell pt-5 pb-2 sm:pt-7">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 border-b pb-3 sm:pb-5">
        <h1 className="font-heading text-[30px] leading-[1.08] font-extrabold sm:text-[clamp(32px,3.9vw,42px)]">{headline}</h1>
        <nav aria-label="On this page" className="flex flex-wrap gap-x-5 text-[13px] font-medium text-primary">
          <a href="#spending" className="py-1.5 hover:underline min-[960px]:hidden">Spending ↓</a>
          <a href="#bills" className="py-1.5 hover:underline min-[960px]:hidden">AI bills ↓</a>
          <a href="#campaigns" className="py-1.5 hover:underline">Campaign ties ↓</a>
          <a href="#weekly-heading" className="py-1.5 hover:underline max-[960px]:hidden">This week ↓</a>
        </nav>
      </header>
      <div className="grid gap-y-8 pt-5 sm:pt-6 min-[960px]:grid-cols-[1.11fr_1fr] min-[960px]:gap-x-[3%]">
        <section id="spending" aria-labelledby="leaders" className="min-w-0 min-[960px]:border-r min-[960px]:pr-[5.5%]">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="leaders" className="home-heading">Lobbying totals</h2>
            <Link className="home-link" href={withQuery("/companies", context)}>
              All {count.toLocaleString("en-US")} {scope === "all" ? "organizations" : "companies"} →
            </Link>
          </div>
          <HomeFilters period={period} scope={scope} rolling={window === "trailing4"} />
          <div className="flex items-center justify-between gap-2 pt-3 pb-2">
            <div aria-live="polite" className="shrink-0">
              <span className="block text-xs font-medium text-muted-foreground">All-issue spending</span>
              <strong className="font-heading text-[clamp(28px,3.5vw,40px)] leading-tight font-extrabold tracking-[-0.055em]">
                <ExactValue detail={formatMoney(amount)}>{formatCompactMoney(amount)}</ExactValue>
              </strong>
              <div className="mt-0.5 text-xs text-muted-foreground sm:text-[13px]">{range ?? periodLabel(period)}</div>
              {pct !== null && prior && <div className="text-xs text-muted-foreground">{formatSignedPct(pct)} vs {periodLabel(prior)}</div>}
            </div>
            <QuarterChart points={points} period={period} scope={scope} />
          </div>
          <p className="mb-1 text-[13px] leading-5 text-muted-foreground">
            {count.toLocaleString("en-US")} {groups[scope]} reported lobbying Congress in filings that mention AI. Filings don’t itemize spending on AI or individual bills.
          </p>
          <HomeLeaderboard key={[period, window, scope].join("/")} data={homeSpending(overview)} context={context} />
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
            <Link className="home-link" href={withQuery("/trends", { ...context, scope }) + "#companies"}>Company trends →</Link>
            <Link className="home-link" href={withQuery("/filings", context)}>View filings →</Link>
            <Link className="home-link" href={withQuery("/method", context)}>How we count</Link>
          </div>
        </section>
        <HomeBills />
      </div>
      <HomePac />
      <Suspense fallback={null}><WeeklyBrief /></Suspense>
      {map?.preview && <LobbyingMapPreview map={map} />}
      <nav aria-label="Explore more" className="mt-5 flex flex-wrap gap-x-6 gap-y-3">
        <Link className="home-link" href="/feed">All policy updates →</Link>
        {!map?.preview && <LobbyingMapLink period={period} compact />}
        <Link className="home-link" href="/network#funding">Follow the money</Link>
        <Link className="home-link" href="/compare">Compare positions on {issues.length} issues</Link>
      </nav>
    </main>
  );
}

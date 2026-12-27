import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { WeeklyBrief } from "@/components/weekly-brief";
import { FeaturedCompanyStrip } from "@/components/company-priority";
import { ExactValue } from "@/components/exact-value";
import { HomeFilters } from "@/components/home-filters";
import { HomeLeaderboard } from "@/components/home-leaderboard";
import { LoadingState } from "@/components/loading-state";
import { LobbyingMapLink, LobbyingMapPreview } from "@/components/lobbying-map-preview";
import { QuarterChart } from "@/components/quarter-chart";
import { quarterOverview } from "@/lib/developments";
import { issues } from "@/lib/evidence";
import { formatCompactMoney, formatMoney, formatRankedMoney, formatSignedPct } from "@/lib/format";
import { getLobbyingMap } from "@/lib/lobbying-map";
import { scopeParam, withQuery } from "@/lib/query";
import { siteShareMetadata } from "@/lib/site-preview";
import { periodLabel, resolvePeriod, resolveScope } from "@/lib/snapshot";

const headline = "Who’s lobbying Congress on AI?";

export const metadata: Metadata = {
  title: `${headline} · Lobbied`,
  description: "See who lobbies Congress on AI, compare spending and read the original federal filings.",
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
  const { period, window, range, amount, prior, points, pct, count, positive, leaders, featured, highlight } =
    quarterOverview(params.period, scope, params.window);
  const context = { period, scope: scopeParam(scope), chamber: "congress", window: window === "quarter" ? undefined : window };
  const change = highlight?.delta;
  const hasChange = change != null && change !== 0 && highlight.pct !== null;
  const map = scope === "tech-company" ? getLobbyingMap(period) : null;
  return (
    <main className="page-shell pt-5 pb-2 sm:pt-9">
      <h1 className="font-heading text-[30px] leading-[1.08] font-extrabold min-[696px]:text-[clamp(28px,3.9vw,42px)]">
        {headline}
      </h1>
      <HomeFilters period={period} scope={scope} rolling={window === "trailing4"} />
      <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground sm:text-sm" aria-live="polite">
        {count.toLocaleString("en-US")} {groups[scope]} reported contact with Congress in filings that mention AI. {positive.toLocaleString("en-US")} reported positive totals.
      </p>
      <FeaturedCompanyStrip caption="Rank · All-issue lobbying" companies={featured.map(({ slug, name, row }) => ({
        slug, name, href: withQuery(`/companies/${slug}`, context),
        detail: row?.reported ? `#${row.rank} · ${formatRankedMoney(row.amount)}` : row ? "No total" : "No matching filing",
        title: row?.reported ? `${name} · Rank ${row.rank} of ${count} · ${formatMoney(row.amount)}` : undefined,
      }))} />
      <div className="grid gap-5 py-[18px] min-[696px]:grid-cols-[1.45fr_1fr] min-[696px]:gap-x-[3%] min-[696px]:pt-6 min-[696px]:pb-5">
        <HomeLeaderboard rows={leaders} count={count} context={context} prior={prior} />
        <section aria-labelledby="total" className="flex min-w-0 flex-col border-t pt-[18px] min-[696px]:border-t-0 min-[696px]:border-l min-[696px]:pt-0 min-[696px]:pl-[6%] min-[831px]:pl-[8%]">
          <h2 id="total" className="home-heading">All-issue lobbying</h2>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-3.5 gap-y-1">
            <strong className="font-heading text-4xl leading-[1.08] font-extrabold tracking-[-0.055em] min-[831px]:text-[43px]">
              <ExactValue detail={formatMoney(amount)}>{formatCompactMoney(amount)}</ExactValue>
            </strong>
            {range && <span className="text-[13px] text-muted-foreground">{range}</span>}
            {pct !== null && prior && <span className="text-[13px] text-muted-foreground">{formatSignedPct(pct)} vs {periodLabel(prior)}</span>}
          </div>
          <QuarterChart points={points} period={period} scope={scope} />
          <p className="mb-3 text-[13px] leading-normal text-muted-foreground">
            Federal filings combine spending across all issues. They don’t break out AI spending.
          </p>
          <div className="mt-auto flex flex-wrap gap-4">
            <Link className="home-link" href={withQuery("/method", context)}>How we count</Link>
            <Link className="home-link" href={withQuery("/filings", context)}>View filings →</Link>
          </div>
        </section>
      </div>
      {highlight && (
        <section aria-live="polite" className="flex flex-wrap items-baseline gap-x-6 gap-y-2 bg-[#f0f5ff] p-4 sm:px-5 sm:py-[17px]">
          <h2 className="text-xs font-semibold tracking-[0.04em] text-primary uppercase">
            {hasChange ? `Change in Q${period.slice(-1)}` : prior || range ? "Top spender" : "First quarter tracked"}
          </h2>
          <Link className="font-semibold tracking-[-0.01em] underline-offset-3 hover:underline" href={withQuery(`/companies/${highlight.slug}`, context)}>
            {hasChange
              ? `${highlight.name}’s all-issue lobbying ${change > 0 ? "rose" : "fell"} ${Math.round(Math.abs(highlight.pct!))}%, from ${formatRankedMoney(highlight.amount - change)} to ${formatRankedMoney(highlight.amount)}.`
              : `${highlight.name} led the ranking at ${formatRankedMoney(highlight.amount)}.`} →
          </Link>
        </section>
      )}
      <WeeklyBrief />
      {map?.preview && <LobbyingMapPreview map={map} />}
      <nav aria-label="Explore more" className="mt-5 flex flex-wrap gap-x-6 gap-y-3">
        <Link className="home-link" href="/feed">All policy updates →</Link>
        {!map?.preview && <LobbyingMapLink period={period} compact />}
        <Link className="home-link" href="/network#funding">Follow the money</Link>
        <Link className="home-link" href="/compare">Compare positions on {issues.length} issues</Link>
        <Link className="home-link" href={withQuery("/trends", { ...context, scope }) + "#companies"}>Company trends</Link>
      </nav>
    </main>
  );
}

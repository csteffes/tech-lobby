import Link from "next/link";
import { Suspense } from "react";
import { CategoryTrendsChart, type CategorySeriesRow } from "@/components/category-trends-chart";
import { PeriodNav } from "@/components/period-nav";
import { ScopeNav } from "@/components/scope-nav";
import { TrendBars } from "@/components/trend-bars";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  CATEGORY_COLORS,
  formatCompactMoney,
  formatMoney,
  formatSignedPct,
  scopeLabel,
} from "@/lib/format";
import {
  buildHref,
  categoryTrendSummary,
  companiesInScope,
  periodLabel,
  resolvePeriod,
  resolveScope,
  snapshot,
  topCompaniesForCategory,
  totalFor,
} from "@/lib/snapshot";

export default function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; scope?: string }>;
}) {
  return (
    <Suspense fallback={<HomeFallback />}>
      <HomeContent searchParams={searchParams} />
    </Suspense>
  );
}

function HomeFallback() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 text-sm text-muted-foreground sm:px-6">
      Loading quarterly totals…
    </main>
  );
}

async function HomeContent({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; scope?: string }>;
}) {
  const params = await searchParams;
  const periodId = resolvePeriod(params.period);
  const scope = resolveScope(params.scope);
  const hasData = snapshot.filingCount > 0;

  const categoryCards = snapshot.categories.map((category) => {
    const metrics = categoryTrendSummary(category.id, periodId, scope);
    const points = snapshot.periods.map((period) => ({
      periodId: period.id,
      label: period.label,
      amount: totalFor(category.id, period.id, scope)?.amount ?? 0,
      clientCount: totalFor(category.id, period.id, scope)?.clientCount ?? 0,
      filingCount: totalFor(category.id, period.id, scope)?.filingCount ?? 0,
    }));
    const leaders = topCompaniesForCategory(category.id, periodId, scope, 3);
    return { category, metrics, points, leaders };
  });

  const chartSeries: CategorySeriesRow[] = categoryCards.map(({ category, points }) => ({
    id: category.id,
    name: category.name,
    shortName: category.shortName,
    points,
  }));

  // Rank categories by 7Q growth (or YoY/QoQ fallback) to spotlight what is trending
  const fastestCategory = [...categoryCards].sort((a, b) => {
    const aScore = a.metrics.sinceStartPct ?? a.metrics.yoyPct ?? a.metrics.qoqPct ?? -999;
    const bScore = b.metrics.sinceStartPct ?? b.metrics.yoyPct ?? b.metrics.qoqPct ?? -999;
    return bScore - aScore;
  })[0];

  // Top companies in scope lobbying Congress during the selected period
  const scopedCompanies = companiesInScope(scope);
  const congressInPeriod = scopedCompanies
    .map((company) => {
      const entry = company.byPeriod[periodId];
      if (!entry || (!entry.lobbiedHouse && !entry.lobbiedSenate)) return null;
      return { company, entry };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => b.entry.amount - a.entry.amount);

  const topSpender = congressInPeriod[0];
  const combinedCongressSpend = congressInPeriod.reduce((sum, item) => sum + item.entry.amount, 0);

  // Fastest-rising company in scope lobbying Congress during the selected period (>= $250K)
  const fastestMover = [...congressInPeriod]
    .filter(({ entry, company }) => entry.amount >= 250_000 && company.periodGrowthPct != null)
    .sort((a, b) => (b.company.periodGrowthPct ?? -999) - (a.company.periodGrowthPct ?? -999))[0]
    ?.company;

  const categoryShortMap = Object.fromEntries(
    snapshot.categories.map((c) => [c.id, c.shortName]),
  );

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-8 sm:px-6">
      <section className="max-w-3xl space-y-3">
        <Badge variant="outline">LDA quarterly reports · 2025 Q1 – {periodLabel(snapshot.latestPeriodId)}</Badge>
        <h1 className="font-heading text-4xl leading-tight tracking-tight sm:text-5xl">
          Which tech sectors and companies are driving lobbying in Congress
        </h1>
        <p className="text-base leading-7 text-muted-foreground">
          Track quarterly lobbying momentum across seven technology categories and see
          which technology companies spend the most lobbying the U.S. House and Senate.
          Default figures isolate technology companies so broad trade groups do not crowd
          out the rankings.
        </p>
      </section>

      {!hasData ? (
        <Card>
          <CardHeader>
            <CardTitle>No filings loaded yet</CardTitle>
            <CardDescription>
              The lobbying snapshot has not been built. Run the ingest and snapshot
              scripts, then reload this page.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <PeriodNav periodId={periodId} basePath="/" scope={scope} />
            <ScopeNav scope={scope} periodId={periodId} basePath="/" />
          </div>

          {/* Executive pulse strip */}
          <section className="grid gap-4 md:grid-cols-3">
            <Card>
              <CardHeader>
                <CardDescription>Fastest-trending category ({periodLabel(periodId)})</CardDescription>
                <CardTitle className="font-heading text-2xl">
                  {fastestCategory ? (
                    <Link
                      href={buildHref(`/categories/${fastestCategory.category.id}`, {
                        period: periodId,
                        scope,
                      })}
                      className="hover:underline"
                    >
                      {fastestCategory.category.name}
                    </Link>
                  ) : (
                    "—"
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                {fastestCategory ? (
                  <>
                    <span className="font-semibold text-emerald-700">
                      {formatSignedPct(
                        fastestCategory.metrics.sinceStartPct ??
                          fastestCategory.metrics.yoyPct ??
                          fastestCategory.metrics.qoqPct,
                      ) ?? "0%"}{" "}
                      {fastestCategory.metrics.sinceStartPct != null
                        ? "since 2025 Q1"
                        : "vs prior"}
                    </span>{" "}
                    · {formatCompactMoney(fastestCategory.metrics.amount)} across{" "}
                    {fastestCategory.metrics.clientCount} orgs
                  </>
                ) : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardDescription>
                  #1 spender lobbying Congress ({periodLabel(periodId)})
                </CardDescription>
                <CardTitle className="font-heading text-2xl">
                  {topSpender ? (
                    <Link
                      href={`/companies/${topSpender.company.slug}`}
                      className="hover:underline"
                    >
                      {topSpender.company.name}
                    </Link>
                  ) : (
                    "—"
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                {topSpender ? (
                  <>
                    <span className="font-semibold text-foreground">
                      {formatMoney(topSpender.entry.amount)}
                    </span>{" "}
                    in {periodLabel(periodId)} ·{" "}
                    {formatCompactMoney(topSpender.company.trailing4Amount)} trailing 4Q
                  </>
                ) : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardDescription>
                  {scopeLabel(scope)} lobbying Congress ({periodLabel(periodId)})
                </CardDescription>
                <CardTitle className="font-heading text-2xl tabular-nums">
                  {formatCompactMoney(combinedCongressSpend)}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                {congressInPeriod.length.toLocaleString()} organizations contacted the House or
                Senate
                {fastestMover ? (
                  <>
                    {" "}
                    · fastest riser:{" "}
                    <Link
                      href={`/companies/${fastestMover.slug}`}
                      className="font-medium text-foreground underline-offset-2 hover:underline"
                    >
                      {fastestMover.name}
                    </Link>{" "}
                    ({formatSignedPct(fastestMover.periodGrowthPct)})
                  </>
                ) : null}
              </CardContent>
            </Card>
          </section>

          {/* Interactive multi-category trend comparison */}
          <Card>
            <CardHeader>
              <CardTitle className="font-heading text-2xl">
                Category lobbying trends (2025 Q1 – {periodLabel(snapshot.latestPeriodId)})
              </CardTitle>
              <CardDescription>
                Compare how fast each technology category is growing in{" "}
                {scopeLabel(scope).toLowerCase()} lobbying. Switch between the 2025 Q1 growth
                index, dollar totals, and active organization count.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <CategoryTrendsChart
                periods={snapshot.periods}
                series={chartSeries}
                selectedPeriodId={periodId}
                scope={scope}
              />
            </CardContent>
          </Card>

          {/* Top 10 companies lobbying Congress */}
          <Card>
            <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <CardTitle className="font-heading text-2xl">
                  Top {scopeLabel(scope).toLowerCase()} lobbying Congress in {periodLabel(periodId)}
                </CardTitle>
                <CardDescription>
                  Ranked by quarterly lobbying spend on filings that directly contacted the
                  U.S. House of Representatives or Senate.
                </CardDescription>
              </div>
              <Link
                href="/companies"
                className="text-sm font-medium text-primary underline-offset-2 hover:underline"
              >
                Explore all {scopedCompanies.length} organizations →
              </Link>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">#</TableHead>
                    <TableHead>Company</TableHead>
                    <TableHead className="text-right">{periodLabel(periodId)}</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">Trailing 4Q</TableHead>
                    <TableHead className="hidden text-right md:table-cell">vs 25 Q1</TableHead>
                    <TableHead className="hidden md:table-cell">Chambers</TableHead>
                    <TableHead className="hidden lg:table-cell">Tech categories</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {congressInPeriod.slice(0, 10).map(({ company, entry }, idx) => {
                    const growth = formatSignedPct(company.periodGrowthPct);
                    return (
                      <TableRow key={company.slug}>
                        <TableCell className="text-xs tabular-nums text-muted-foreground">
                          {idx + 1}
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          <Link
                            href={`/companies/${company.slug}`}
                            className="font-medium text-foreground underline-offset-2 hover:underline"
                          >
                            {company.name}
                          </Link>
                          <div className="mt-1 flex flex-wrap gap-1 md:hidden">
                            {entry.lobbiedHouse ? <Badge variant="outline">House</Badge> : null}
                            {entry.lobbiedSenate ? <Badge variant="outline">Senate</Badge> : null}
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-semibold tabular-nums">
                          {formatMoney(entry.amount)}
                        </TableCell>
                        <TableCell className="hidden text-right tabular-nums text-muted-foreground sm:table-cell">
                          {formatCompactMoney(company.trailing4Amount)}
                        </TableCell>
                        <TableCell className="hidden text-right tabular-nums md:table-cell">
                          {growth ? (
                            <span
                              className={
                                (company.periodGrowthPct ?? 0) >= 0
                                  ? "font-medium text-emerald-700"
                                  : "font-medium text-rose-700"
                              }
                            >
                              {growth}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">New</span>
                          )}
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          <div className="flex gap-1">
                            {entry.lobbiedHouse ? <Badge variant="outline">House</Badge> : null}
                            {entry.lobbiedSenate ? <Badge variant="outline">Senate</Badge> : null}
                          </div>
                        </TableCell>
                        <TableCell className="hidden whitespace-normal lg:table-cell">
                          <div className="flex flex-wrap gap-1">
                            {entry.categories.slice(0, 4).map((catId) => (
                              <Badge key={catId} variant="secondary">
                                {categoryShortMap[catId] ?? catId}
                              </Badge>
                            ))}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {/* Seven category cards */}
          <section className="space-y-3">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
              <h2 className="font-heading text-2xl tracking-tight">
                Breakdown by technology category
              </h2>
              <p className="text-xs text-muted-foreground">
                Showing {scopeLabel(scope).toLowerCase()} · click a category for all clients and filings
              </p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {categoryCards.map(({ category, metrics, points, leaders }) => {
                const qoqText = formatSignedPct(metrics.qoqPct);
                const yoyText = formatSignedPct(metrics.yoyPct);
                const startText = formatSignedPct(metrics.sinceStartPct);
                return (
                  <Card key={category.id}>
                    <CardHeader>
                      <div className="flex items-start justify-between gap-2">
                        <CardTitle className="font-heading text-2xl">
                          <Link
                            href={buildHref(`/categories/${category.id}`, { period: periodId, scope })}
                            className="hover:underline"
                          >
                            {category.name}
                          </Link>
                        </CardTitle>
                        {startText ? (
                          <Badge
                            variant="outline"
                            className={
                              (metrics.sinceStartPct ?? 0) >= 0
                                ? "border-emerald-700/30 text-emerald-800"
                                : "border-rose-700/30 text-rose-800"
                            }
                          >
                            {startText} vs 25 Q1
                          </Badge>
                        ) : null}
                      </div>
                      <CardDescription>{category.summary}</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                        <div>
                          <p className="text-3xl font-semibold tracking-tight tabular-nums">
                            {formatMoney(metrics.amount)}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            {metrics.clientCount} orgs · {metrics.filingCount} filings
                            {metrics.newClientCount > 0 ? ` · +${metrics.newClientCount} new` : ""}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                          {qoqText ? <span>{qoqText} QoQ</span> : null}
                          {yoyText ? <span>{yoyText} YoY</span> : null}
                        </div>
                      </div>
                      <TrendBars
                        values={points}
                        selectedPeriodId={periodId}
                        color={CATEGORY_COLORS[category.id]}
                      />
                      {leaders.length > 0 ? (
                        <div className="border-t border-border/70 pt-3 text-xs text-muted-foreground">
                          <span className="font-medium text-foreground">Top spenders: </span>
                          {leaders.map((leader, idx) => (
                            <span key={leader.slug}>
                              {idx > 0 ? ", " : ""}
                              <Link
                                href={`/companies/${leader.slug}`}
                                className="text-foreground underline-offset-2 hover:underline"
                              >
                                {leader.name}
                              </Link>{" "}
                              ({formatCompactMoney(leader.amount)})
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </section>

          <p className="text-sm text-muted-foreground">
            Latest snapshot covers {snapshot.periods.map((period) => period.label).join(", ")} and{" "}
            {snapshot.filingCount.toLocaleString()} matched filings across{" "}
            {snapshot.companies.length.toLocaleString()} consolidated organizations. Category
            totals overlap when one organization lobbies on more than one technology, and use each
            organization&apos;s full quarterly total. Retrieved{" "}
            {snapshot.retrievedAt ?? "date unavailable"} from{" "}
            <a className="underline" href={snapshot.sourceUrl}>
              {snapshot.sourceName}
            </a>
            . {snapshot.citation}
          </p>
        </>
      )}
    </main>
  );
}

import Link from "next/link";
import { Suspense } from "react";
import { CompanyIdentity } from "@/components/company-logo";
import { CompanyTrendsChart, type CompanyTrendSeries } from "@/components/company-trends-chart";
import { FilingSearch } from "@/components/filing-search";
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
  categoryTrendSummary,
  companiesInScope,
  filingsForPeriod,
  periodLabel,
  resolvePeriod,
  resolveScope,
  snapshot,
  totalFor,
} from "@/lib/snapshot";
import { MAJOR_AI_COMPANIES } from "@/lib/watchlist";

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
    <main className="page-shell text-sm text-muted-foreground">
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
  const metrics = categoryTrendSummary("ai", periodId, scope);
  const filings = filingsForPeriod(periodId, scope);
  const aiCategory = snapshot.categories[0];

  const trendPoints = snapshot.periods.map((period) => ({
    periodId: period.id,
    label: period.label,
    amount: totalFor("ai", period.id, scope)?.amount ?? 0,
    clientCount: totalFor("ai", period.id, scope)?.clientCount ?? 0,
    filingCount: totalFor("ai", period.id, scope)?.filingCount ?? 0,
  }));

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

  const fastestMover = [...congressInPeriod]
    .filter(({ entry, company }) => entry.amount >= 250_000 && company.periodGrowthPct != null)
    .sort((a, b) => (b.company.periodGrowthPct ?? -999) - (a.company.periodGrowthPct ?? -999))[0]
    ?.company;

  const growthText = formatSignedPct(metrics.sinceStartPct ?? metrics.yoyPct ?? metrics.qoqPct);
  const qoqText = formatSignedPct(metrics.qoqPct);
  const yoyText = formatSignedPct(metrics.yoyPct);

  const majorCompanySeries: CompanyTrendSeries[] = MAJOR_AI_COMPANIES.flatMap((item) => {
    const company = snapshot.companies.find((entry) => entry.slug === item.slug);
    if (!company) return [];
    return [
      {
        slug: company.slug,
        name: item.name,
        color: item.color,
        points: snapshot.periods.map((period) => ({
          periodId: period.id,
          label: period.label,
          amount: company.byPeriod[period.id]?.amount ?? 0,
        })),
      },
    ];
  });

  return (
    <main className="page-shell gap-7 sm:gap-8">
      <section className="grid gap-6 border-b border-border pb-7 lg:grid-cols-[minmax(0,1.35fr)_minmax(17rem,0.65fr)] lg:items-end lg:gap-8 lg:pb-8">
        <div className="max-w-2xl space-y-3 sm:space-y-4">
          <p className="text-sm font-semibold text-muted-foreground">
            LDA quarterly reports · 2025 Q1 – {periodLabel(snapshot.latestPeriodId)}
          </p>
          <h1 className="font-heading text-[2.6rem] leading-[0.95] font-extrabold sm:text-6xl">
            AI lobbying desk
          </h1>
          <p className="text-[15px] leading-6 text-muted-foreground">
            Who is spending to shape artificial intelligence policy in Congress, and how
            that spending is moving. A filing counts when its specific-issue text
            discusses AI. Each dollar figure is the organization&apos;s total lobbying spending
            on every issue that quarter, because federal reports do not split dollars by
            issue. Default figures cover technology companies and venture firms.
          </p>
        </div>
        {hasData ? (
          <dl className="divide-y divide-border">
            <div className="flex items-baseline justify-between gap-4 py-3">
              <dt className="min-w-0 text-sm text-muted-foreground">
                <span className="sm:hidden">Congress lobbying total</span>
                <span className="hidden sm:inline">{scopeLabel(scope)} lobbying Congress, AI filings</span>
                <span className="mt-0.5 block text-xs">{periodLabel(periodId)}</span>
              </dt>
              <dd className="shrink-0 font-heading text-2xl font-extrabold tabular-nums">
                {formatCompactMoney(combinedCongressSpend)}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-3">
              <dt className="min-w-0 text-sm text-muted-foreground">
                <span className="sm:hidden">Orgs contacting Congress</span>
                <span className="hidden sm:inline">Organizations contacting the House or Senate</span>
              </dt>
              <dd className="shrink-0 font-heading text-2xl font-extrabold tabular-nums">
                {congressInPeriod.length.toLocaleString()}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-3">
              <dt className="min-w-0 text-sm text-muted-foreground">
                Total vs 2025 Q1
                <span className="mt-0.5 block text-xs">{scopeLabel(scope)}</span>
              </dt>
              <dd className="shrink-0 font-heading text-2xl font-extrabold tabular-nums text-emerald-700">
                {growthText ?? "Baseline"}
              </dd>
            </div>
          </dl>
        ) : null}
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
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <PeriodNav periodId={periodId} basePath="/" scope={scope} />
            <ScopeNav scope={scope} periodId={periodId} basePath="/" />
          </div>

          <section className="grid gap-6 border-b border-border pb-6 sm:grid-cols-2">
            <div>
              <p className="text-sm text-muted-foreground">
                #1 lobbying total among AI filers contacting Congress · {periodLabel(periodId)}
              </p>
              <div className="mt-1">
                {topSpender ? (
                  <CompanyIdentity
                    slug={topSpender.company.slug}
                    name={topSpender.company.name}
                    href={`/companies/${topSpender.company.slug}`}
                    size="md"
                    nameClassName="font-heading text-2xl font-extrabold"
                  />
                ) : (
                  <p className="font-heading text-2xl font-extrabold">—</p>
                )}
              </div>
              {topSpender ? (
                <p className="mt-1 text-sm text-muted-foreground">
                  <span className="font-semibold text-foreground">
                    {formatMoney(topSpender.entry.amount)}
                  </span>{" "}
                  this quarter · {formatCompactMoney(topSpender.company.trailing4Amount)} trailing 4Q
                </p>
              ) : null}
            </div>
            <div>
              <p className="text-sm text-muted-foreground">
                Fastest riser among organizations reporting at least $250K
              </p>
              <div className="mt-1">
                {fastestMover ? (
                  <CompanyIdentity
                    slug={fastestMover.slug}
                    name={fastestMover.name}
                    href={`/companies/${fastestMover.slug}`}
                    size="md"
                    nameClassName="font-heading text-2xl font-extrabold"
                  />
                ) : (
                  <p className="font-heading text-2xl font-extrabold">—</p>
                )}
              </div>
              {fastestMover ? (
                <p className="mt-1 text-sm font-semibold text-emerald-700">
                  {formatSignedPct(fastestMover.periodGrowthPct)} since 2025 Q1
                </p>
              ) : (
                <p className="mt-1 text-sm text-muted-foreground">
                  No organization in this view has a comparable 2025 Q1 total and at least $250K this quarter.
                </p>
              )}
            </div>
          </section>

          <Card>
            <CardHeader>
              <CardTitle className="font-heading text-xl sm:text-2xl">
                AI lobbying trend
                <span className="mt-1 block text-base font-semibold text-muted-foreground sm:mt-0 sm:inline sm:text-2xl sm:text-foreground">
                  <span className="sm:hidden">2025 Q1 – {periodLabel(snapshot.latestPeriodId)}</span>
                  <span className="hidden sm:inline"> (2025 Q1 – {periodLabel(snapshot.latestPeriodId)})</span>
                </span>
              </CardTitle>
              <CardDescription>
                Quarterly {scopeLabel(scope).toLowerCase()} lobbying totals, all issues, for
                organizations whose filings discuss artificial intelligence. {qoqText ? `${qoqText} vs prior quarter` : "First quarter in the snapshot"}
                {yoyText ? ` · ${yoyText} YoY` : ""}.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-[1.75rem] font-semibold tracking-tight tabular-nums sm:text-3xl">
                    {formatMoney(metrics.amount)}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {metrics.clientCount} orgs · {metrics.filingCount} filings
                    {metrics.newClientCount > 0 ? ` · +${metrics.newClientCount} new` : ""}
                  </p>
                </div>
                <p className="text-xs text-muted-foreground">
                  {metrics.congressClientCount} contacted Congress ·{" "}
                  {formatMoney(metrics.congressAmount)}
                </p>
              </div>
              <TrendBars
                values={trendPoints}
                selectedPeriodId={periodId}
                color={CATEGORY_COLORS.ai}
                showValues
              />
              {aiCategory?.topAgencies.length ? (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-3">
                  <span className="text-xs font-medium text-muted-foreground">
                    Most-contacted executive agencies (tech companies):
                  </span>
                  {aiCategory.topAgencies.map((agency) => (
                    <Badge key={agency} variant="outline" className="text-[11px]">
                      {agency}
                    </Badge>
                  ))}
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="font-heading text-xl sm:text-2xl">
                Major AI companies over time
              </CardTitle>
              <CardDescription>
                Quarterly all-issue lobbying totals for OpenAI, Google, Anthropic, SpaceX, Meta,
                Amazon, Nvidia, and Microsoft, in quarters when their filings discussed AI, from 2025 Q1 through{" "}
                {periodLabel(snapshot.latestPeriodId)}. SpaceX’s filings first discuss AI
                in 2026 Q2.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <CompanyTrendsChart
                periods={snapshot.periods}
                series={majorCompanySeries}
                selectedPeriodId={periodId}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <CardTitle className="font-heading text-xl sm:text-2xl">
                  Top {scopeLabel(scope).toLowerCase()} contacting Congress on AI filings in{" "}
                  {periodLabel(periodId)}
                </CardTitle>
                <CardDescription>
                  Ranked by quarterly all-issue lobbying totals, counting only filings that discuss AI and
                  report contact with the U.S. House of Representatives or Senate.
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
                          <CompanyIdentity
                            slug={company.slug}
                            name={company.name}
                            href={`/companies/${company.slug}`}
                          />
                          <div className="mt-1.5 flex flex-wrap gap-1">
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
                            <span className="text-xs text-muted-foreground">Not comparable</span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="font-heading text-xl sm:text-2xl">
                AI filings in {periodLabel(periodId)}
              </CardTitle>
              <CardDescription>
                Search the matched disclosures, then open an organization or the original
                LDA.gov filing.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <FilingSearch
                filings={filings}
                emptyLabel={`No AI filings matched this view in ${periodLabel(periodId)}.`}
              />
            </CardContent>
          </Card>

          <p className="text-sm text-muted-foreground">
            Latest snapshot covers {snapshot.periods.map((period) => period.label).join(", ")} and{" "}
            {snapshot.filingCount.toLocaleString()} AI-matched filings across{" "}
            {snapshot.companies.length.toLocaleString()} consolidated organizations. Amounts are each organization&apos;s reconciled quarterly total on every issue,
            because LD-2 reports do not split dollars by issue.{" "}
            <a href="/method" className="underline underline-offset-2">
              How the totals are built
            </a>
            .
          </p>
        </>
      )}
    </main>
  );
}

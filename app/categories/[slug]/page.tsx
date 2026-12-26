import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { CompanyIdentity } from "@/components/company-logo";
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
  formatMoney,
  formatSignedPct,
  orgTypeLabel,
  scopeLabel,
} from "@/lib/format";
import {
  buildHref,
  categoryNameMap,
  categoryTrendSummary,
  filingsForCategory,
  periodLabel,
  resolvePeriod,
  resolveScope,
  snapshot,
  topCompaniesForCategory,
  totalFor,
} from "@/lib/snapshot";

export default function CategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ period?: string; scope?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-[1240px] px-4 py-8 text-sm text-muted-foreground sm:px-6">
          Loading category totals…
        </main>
      }
    >
      <CategoryContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function CategoryContent({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ period?: string; scope?: string }>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const category = snapshot.categories.find((item) => item.id === slug);
  if (!category) notFound();

  const periodId = resolvePeriod(query.period);
  const scope = resolveScope(query.scope);
  const metrics = categoryTrendSummary(category.id, periodId, scope);
  const clients = topCompaniesForCategory(category.id, periodId, scope, 20);
  const filings = filingsForCategory(category.id, periodId, scope);

  const trendValues = snapshot.periods.map((period) => ({
    periodId: period.id,
    label: period.label,
    amount: totalFor(category.id, period.id, scope)?.amount ?? 0,
  }));

  const qoqText = formatSignedPct(metrics.qoqPct);
  const yoyText = formatSignedPct(metrics.yoyPct);
  const startText = formatSignedPct(metrics.sinceStartPct);

  return (
    <main className="mx-auto flex w-full max-w-[1240px] flex-col gap-6 px-4 py-8 sm:px-6">
      <div className="space-y-2">
        <Link
          href={buildHref("/", { period: periodId, scope })}
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          ← Back to overview
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-heading text-4xl leading-[0.95] font-extrabold sm:text-5xl">{category.name}</h1>
          {startText ? (
            <Badge
              variant="outline"
              className={
                (metrics.sinceStartPct ?? 0) >= 0
                  ? "border-emerald-700/30 text-emerald-800"
                  : "border-rose-700/30 text-rose-800"
              }
            >
              {startText} since 2025 Q1
            </Badge>
          ) : null}
        </div>
        <p className="max-w-3xl text-muted-foreground">{category.summary}</p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <PeriodNav
          periodId={periodId}
          basePath={`/categories/${category.id}`}
          scope={scope}
        />
        <ScopeNav
          scope={scope}
          periodId={periodId}
          basePath={`/categories/${category.id}`}
        />
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader>
            <CardDescription>{scopeLabel(scope)} total</CardDescription>
            <CardTitle className="text-3xl tabular-nums">
              {formatMoney(metrics.amount)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {qoqText ? `${qoqText} QoQ` : "First quarter in snapshot"}
            {yoyText ? ` · ${yoyText} YoY` : ""}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardDescription>Active organizations</CardDescription>
            <CardTitle className="text-3xl tabular-nums">{metrics.clientCount}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {metrics.newClientCount > 0
              ? `+${metrics.newClientCount} new vs prior quarter`
              : `${metrics.congressClientCount} contacted Congress`}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardDescription>Lobbied Congress</CardDescription>
            <CardTitle className="text-3xl tabular-nums">
              {metrics.congressClientCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Contacted U.S. House or Senate ({formatMoney(metrics.congressAmount)})
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardDescription>Matched filings</CardDescription>
            <CardTitle className="text-3xl tabular-nums">{metrics.filingCount}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Deduplicated LD-2 filings in {periodLabel(periodId)}
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Quarterly trend ({scopeLabel(scope)})</CardTitle>
          <CardDescription>
            {periodLabel(periodId)} uses each matching organization&apos;s full reconciled
            quarterly lobbying total.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <TrendBars
            values={trendValues}
            selectedPeriodId={periodId}
            color={CATEGORY_COLORS[category.id]}
            showValues
          />
          {category.topAgencies.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-3">
              <span className="text-xs font-medium text-muted-foreground">
                Most-contacted executive agencies (tech companies):
              </span>
              {category.topAgencies.map((agency) => (
                <Badge key={agency} variant="outline" className="text-[11px]">
                  {agency}
                </Badge>
              ))}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <CardTitle>Top spenders in {periodLabel(periodId)}</CardTitle>
            <CardDescription>
              Ranked by each organization&apos;s quarterly lobbying total after parent-company
              consolidation and amendment deduplication.
            </CardDescription>
          </div>
          <Link
            href={`/companies?category=${category.id}`}
            className="text-sm font-medium text-primary underline-offset-2 hover:underline"
          >
            Full company table →
          </Link>
        </CardHeader>
        <CardContent>
          {clients.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No {scopeLabel(scope).toLowerCase()} matched this category in{" "}
              {periodLabel(periodId)}.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Organization</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="hidden md:table-cell">Chambers</TableHead>
                  <TableHead className="hidden sm:table-cell">Basis</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Filings</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {clients.map((client) => (
                  <TableRow key={client.slug}>
                    <TableCell className="whitespace-normal font-medium">
                      <div className="flex flex-wrap items-center gap-2">
                        <CompanyIdentity
                          slug={client.slug}
                          name={client.name}
                          href={`/companies/${client.slug}`}
                        />
                        {scope !== "tech-company" ? (
                          <Badge variant="outline" className="text-[10px]">
                            {orgTypeLabel(client.orgType)}
                          </Badge>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {formatMoney(client.amount)}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <div className="flex gap-1">
                        {client.lobbiedHouse ? <Badge variant="outline">House</Badge> : null}
                        {client.lobbiedSenate ? <Badge variant="outline">Senate</Badge> : null}
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground sm:table-cell">
                      {client.basis === "expenses" ? "In-house expenses" : "Outside-firm income"}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">
                      {client.filingCount}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Filings ({filings.length})</CardTitle>
          <CardDescription>
            Click an organization to inspect its full profile or open the original LDA.gov
            disclosure.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FilingSearch
            filings={filings}
            categoryNames={categoryNameMap}
            emptyLabel={`No filings matched this category in ${periodLabel(periodId)}.`}
          />
        </CardContent>
      </Card>
    </main>
  );
}

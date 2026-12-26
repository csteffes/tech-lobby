import { Suspense } from "react";
import { CompanyIdentity } from "@/components/company-logo";
import { CompaniesTable, type CompanyRowItem } from "@/components/companies-table";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatCompactMoney, formatSignedPct, type CategoryId } from "@/lib/format";
import { periodLabel, snapshot } from "@/lib/snapshot";

export default function CompaniesPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; sort?: string; scope?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-[1240px] px-4 py-8 text-sm text-muted-foreground sm:px-6">
          Loading company rankings…
        </main>
      }
    >
      <CompaniesContent searchParams={searchParams} />
    </Suspense>
  );
}

async function CompaniesContent({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; sort?: string; scope?: string }>;
}) {
  const params = await searchParams;
  const latestLabel = periodLabel(snapshot.latestPeriodId);

  const techCompanies = snapshot.companies.filter((c) => c.orgType === "tech-company");
  const congressTechAllTime = techCompanies.filter((c) => c.lobbiedCongress);
  const congressTechLatest = techCompanies.filter((c) => {
    const entry = c.byPeriod[snapshot.latestPeriodId];
    return Boolean(entry && (entry.lobbiedHouse || entry.lobbiedSenate));
  });
  const latestTotal = congressTechLatest.reduce((sum, c) => sum + c.latestAmount, 0);
  const trailing4Total = congressTechAllTime.reduce((sum, c) => sum + c.trailing4Amount, 0);

  const fastestGrower = [...congressTechLatest]
    .filter((c) => c.latestAmount >= 250_000 && c.periodGrowthPct != null)
    .sort((a, b) => (b.periodGrowthPct ?? -999) - (a.periodGrowthPct ?? -999))[0];

  const compactCompanies: CompanyRowItem[] = snapshot.companies.map((c) => ({
    slug: c.slug,
    name: c.name,
    orgType: c.orgType,
    description: c.description,
    categories: c.categories,
    lobbiedHouse: c.lobbiedHouse,
    lobbiedSenate: c.lobbiedSenate,
    lobbiedCongress: c.lobbiedCongress,
    latestAmount: c.latestAmount,
    trailing4Amount: c.trailing4Amount,
    allPeriodAmount: c.allPeriodAmount,
    qoqDelta: c.qoqDelta,
    qoqPct: c.qoqPct,
    yoyPct: c.yoyPct,
    periodGrowthPct: c.periodGrowthPct,
    filingCount: c.filingCount,
    outsideFirmCount: c.outsideFirmCount,
    byPeriod: Object.fromEntries(
      Object.entries(c.byPeriod).map(([pid, entry]) => [
        pid,
        {
          amount: entry.amount,
          filingCount: entry.filingCount,
          categories: entry.categories,
          lobbiedHouse: entry.lobbiedHouse,
          lobbiedSenate: entry.lobbiedSenate,
        },
      ]),
    ),
  }));

  const validCategory = snapshot.categories.some((c) => c.id === params.category)
    ? (params.category as CategoryId)
    : "all";
  const validSort =
    params.sort === "qoq-delta" ||
    params.sort === "yoy-pct" ||
    params.sort === "growth-7q" ||
    params.sort === "filings"
      ? params.sort
      : "spend";
  const validScope =
    params.scope === "tech-association" ||
    params.scope === "tech-all" ||
    params.scope === "all"
      ? params.scope
      : "tech-company";

  return (
    <main className="mx-auto flex w-full max-w-[1240px] flex-col gap-6 px-4 py-8 sm:px-6">
      <section className="max-w-3xl space-y-3">
        <p className="text-sm font-semibold text-muted-foreground">House and Senate rankings</p>
        <h1 className="font-heading text-4xl leading-[0.95] font-extrabold sm:text-5xl">
          Top technology companies lobbying Congress
        </h1>
        <p className="text-muted-foreground">
          Consolidated parent-company totals across in-house expense reports and outside
          lobbying firms. Filter by House or Senate contact, technology category, and
          timeframe, or sort by fastest-growing spenders.
        </p>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>Tech companies lobbying Congress ({latestLabel})</CardDescription>
            <CardTitle className="text-3xl tabular-nums">
              {formatCompactMoney(latestTotal)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Across {congressTechLatest.length} active tech companies in {latestLabel}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardDescription>Trailing 4-quarter tech spend</CardDescription>
            <CardTitle className="text-3xl tabular-nums">
              {formatCompactMoney(trailing4Total)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {congressTechAllTime.length} tech companies contacted the House or Senate since 2025 Q1
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardDescription>Fastest-growing major spender (25 Q1 → {latestLabel})</CardDescription>
            <CardTitle className="text-2xl">
              {fastestGrower ? (
                <CompanyIdentity
                  slug={fastestGrower.slug}
                  name={fastestGrower.name}
                  href={`/companies/${fastestGrower.slug}`}
                  size="md"
                  nameClassName="font-heading text-2xl font-extrabold"
                />
              ) : (
                "—"
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {fastestGrower ? (
              <>
                <span className="font-semibold text-emerald-700">
                  {formatSignedPct(fastestGrower.periodGrowthPct)}
                </span>{" "}
                ({formatCompactMoney(fastestGrower.firstAmount)} →{" "}
                {formatCompactMoney(fastestGrower.latestAmount)})
              </>
            ) : null}
          </CardContent>
        </Card>
      </section>

      <CompaniesTable
        companies={compactCompanies}
        periods={snapshot.periods}
        latestPeriodId={snapshot.latestPeriodId}
        categories={snapshot.categories.map((c) => ({
          id: c.id,
          name: c.name,
          shortName: c.shortName,
        }))}
        initialScope={validScope}
        initialSort={validSort}
        initialCategory={validCategory}
      />
    </main>
  );
}

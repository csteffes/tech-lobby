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
import { formatCompactMoney, formatSignedPct } from "@/lib/format";
import { periodLabel, snapshot } from "@/lib/snapshot";

export default function CompaniesPage({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string; scope?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="page-shell text-sm text-muted-foreground">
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
  searchParams: Promise<{ sort?: string; scope?: string }>;
}) {
  const params = await searchParams;
  const latestLabel = periodLabel(snapshot.latestPeriodId);

  const techCompanies = snapshot.companies.filter((c) => c.orgType === "tech-company" || c.orgType === "venture");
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
          lobbiedHouse: entry.lobbiedHouse,
          lobbiedSenate: entry.lobbiedSenate,
        },
      ]),
    ),
  }));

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
    <main className="page-shell gap-6">
      <section className="max-w-4xl space-y-3">
        <p className="text-sm font-semibold text-muted-foreground">House and Senate rankings</p>
        <h1 className="font-heading text-[1.95rem] leading-[1.02] font-extrabold sm:text-5xl">
          Top organizations lobbying Congress on AI
        </h1>
        <p className="text-muted-foreground">
          All-issue lobbying totals for organizations whose filings discuss AI, from in-house expense
          reports and outside lobbying firms. Filter by House or Senate contact and timeframe, or sort
          by fastest-growing totals.
        </p>
      </section>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
        <Card>
          <CardHeader>
            <CardDescription>Congress lobbying total ({latestLabel})</CardDescription>
            <CardTitle className="text-2xl tabular-nums sm:text-3xl">
              {formatCompactMoney(latestTotal)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {congressTechLatest.length} tech companies and venture firms contacted Congress
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardDescription>Trailing 4-quarter lobbying total</CardDescription>
            <CardTitle className="text-2xl tabular-nums sm:text-3xl">
              {formatCompactMoney(trailing4Total)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {congressTechAllTime.length} tech companies since 2025 Q1
          </CardContent>
        </Card>

        <Card className="col-span-2 md:col-span-1">
          <CardHeader>
            <CardDescription>Fastest-growing lobbying total</CardDescription>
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
        initialScope={validScope}
        initialSort={validSort}
      />
    </main>
  );
}

import { Suspense } from "react";
import { CompanyIdentity } from "@/components/company-logo";
import { CompaniesTable, type CompanyRowItem } from "@/components/companies-table";
import { Delta } from "@/components/delta";
import { LoadingState } from "@/components/loading-state";
import { PageHeading, Stat } from "@/components/ui-bits";
import { formatCompactMoney, formatMoney } from "@/lib/format";
import { periodLabel, snapshot } from "@/lib/snapshot";

export const metadata = {
  title: "Companies · Lobbied",
  description: "Organizations lobbying Congress on AI, ranked by all-issue quarterly totals.",
};

export default function CompaniesPage({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string; scope?: string }>;
}) {
  return (
    <Suspense
      fallback={<LoadingState label="Loading company rankings…" />}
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
      <PageHeading eyebrow="House and Senate rankings" title="Top organizations lobbying Congress on AI">
        All-issue lobbying totals for organizations whose filings discuss AI, from in-house expense
        reports and outside lobbying firms. Filter by House or Senate contact and timeframe, or sort
        by fastest-growing totals.
      </PageHeading>

      <section className="grid grid-cols-2 gap-6 md:grid-cols-3">
        <Stat
          label={`Congress lobbying total (${latestLabel})`}
          value={formatCompactMoney(latestTotal)}
          note={`${congressTechLatest.length} tech companies and venture firms contacted Congress`}
        />
        <Stat
          label="Trailing 4-quarter lobbying total"
          value={formatCompactMoney(trailing4Total)}
          note={`${congressTechAllTime.length} tech companies since 2025 Q1`}
        />
        <Stat
          label="Fastest-growing lobbying total"
          value={
            fastestGrower ? (
              <CompanyIdentity
                slug={fastestGrower.slug}
                name={fastestGrower.name}
                href={`/companies/${fastestGrower.slug}`}
                size="md"
                nameClassName="font-heading text-2xl font-extrabold"
              />
            ) : (
              "—"
            )
          }
          note={
            fastestGrower ? (
              <>
                <Delta pct={fastestGrower.periodGrowthPct} /> since 2025 Q1 ·{" "}
                {formatMoney(fastestGrower.firstAmount)} to {formatMoney(fastestGrower.latestAmount)}
              </>
            ) : undefined
          }
        />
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

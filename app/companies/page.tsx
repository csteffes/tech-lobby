import { Suspense } from "react";
import { CompanyIdentity } from "@/components/company-logo";
import { CompaniesTable, type CompanyRowItem } from "@/components/companies-table";
import { Delta } from "@/components/delta";
import { LoadingState } from "@/components/loading-state";
import { PageHeading, Stat } from "@/components/ui-bits";
import { companyGrowthDelta, companyGrowthPct } from "@/lib/comparability";
import { directoryAllTimeCount, directoryQuarterCongressCount } from "@/lib/counts";
import { formatCompactMoney, formatMoney } from "@/lib/format";
import { companiesInScope, periodLabel, previousPeriodId, resolvePeriod, resolveScope, snapshot, yoyPeriodId } from "@/lib/snapshot";

export const metadata = {
  title: "Companies · Lobbied",
  description: "Organizations lobbying Congress on AI, ranked by all-issue quarterly totals.",
};

export default function CompaniesPage({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string; scope?: string; period?: string }>;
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
  searchParams: Promise<{ sort?: string; scope?: string; period?: string }>;
}) {
  const params = await searchParams;
  const periodId = resolvePeriod(params.period);
  const latestLabel = periodLabel(periodId);
  const firstPeriodId = snapshot.periods[0]?.id ?? "";
  const priorId = previousPeriodId(periodId);
  const yoyId = yoyPeriodId(periodId);
  const validScope =
    params.scope === "tech-association" ||
    params.scope === "tech-all" ||
    params.scope === "all"
      ? params.scope
      : "tech-company";
  const scopedCompanies =
    validScope === "tech-association"
      ? snapshot.companies.filter((company) => company.orgType === "tech-association")
      : companiesInScope(resolveScope(validScope === "tech-company" ? undefined : validScope));
  const countScope = validScope === "tech-association" ? "tech-all" : resolveScope(validScope === "tech-company" ? undefined : validScope);

  const congressScopedAllTime = scopedCompanies.filter((c) => c.lobbiedCongress);
  const congressScopedSelected = scopedCompanies.filter((c) => {
    const entry = c.byPeriod[periodId];
    return Boolean(entry && (entry.lobbiedHouse || entry.lobbiedSenate));
  });
  const selectedTotal = congressScopedSelected.reduce((sum, c) => sum + (c.byPeriod[periodId]?.amount ?? 0), 0);
  const trailing4Total = congressScopedAllTime.reduce((sum, c) => sum + c.trailing4Amount, 0);
  const directoryCount =
    validScope === "tech-association"
      ? {
          label: `${congressScopedSelected.length.toLocaleString()} tech trade groups contacting Congress`,
          method: "Counted when a filing that discusses AI reports contact with the House or Senate in this quarter.",
        }
      : directoryQuarterCongressCount(periodId, countScope);
  const universe =
    validScope === "tech-association"
      ? {
          label: `${scopedCompanies.length.toLocaleString()} tech trade groups in the directory`,
        }
      : directoryAllTimeCount(countScope);

  const fastestGrower = [...congressScopedSelected]
    .map((company) => ({
      company,
      pct: companyGrowthPct(company, firstPeriodId, periodId),
    }))
    .filter((row) => (row.company.byPeriod[periodId]?.amount ?? 0) >= 250_000 && row.pct != null)
    .sort((a, b) => (b.pct ?? -999) - (a.pct ?? -999))[0];

  const compactCompanies: CompanyRowItem[] = snapshot.companies.map((c) => ({
    slug: c.slug,
    name: c.name,
    orgType: c.orgType,
    description: c.description,
    lobbiedHouse: c.lobbiedHouse,
    lobbiedSenate: c.lobbiedSenate,
    lobbiedCongress: c.lobbiedCongress,
    latestAmount: c.byPeriod[periodId]?.amount ?? 0,
    trailing4Amount: c.trailing4Amount,
    allPeriodAmount: c.allPeriodAmount,
    qoqDelta: companyGrowthDelta(c, priorId, periodId),
    qoqPct: companyGrowthPct(c, priorId, periodId),
    yoyPct: companyGrowthPct(c, yoyId, periodId),
    periodGrowthPct: companyGrowthPct(c, firstPeriodId, periodId),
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
          basis: entry.basis,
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
  return (
    <main className="page-shell gap-6">
      <PageHeading eyebrow="House and Senate rankings" title="Top organizations lobbying Congress on AI">
        All-issue lobbying totals for organizations whose filings discuss AI, from in-house expense
        reports and outside lobbying firms. Filter by House or Senate contact and timeframe, or sort
        by fastest-growing totals. Growth is shown only when both quarters use the same reporting basis
        and the earlier total is above zero.
      </PageHeading>

      <section className="grid grid-cols-2 gap-6 md:grid-cols-3">
        <Stat
          label={`Congress lobbying total (${latestLabel})`}
          value={formatCompactMoney(selectedTotal)}
          note={`${directoryCount.label}. ${directoryCount.method}`}
        />
        <Stat
          label="Trailing 4-quarter lobbying total"
          value={formatCompactMoney(trailing4Total)}
          note={`${congressScopedAllTime.length.toLocaleString()} organizations in this view since 2025 Q1. Directory universe: ${universe.label}.`}
        />
        <Stat
          label="Fastest-growing lobbying total"
          value={
            fastestGrower ? (
              <CompanyIdentity
                slug={fastestGrower.company.slug}
                name={fastestGrower.company.name}
                href={`/companies/${fastestGrower.company.slug}`}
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
                <Delta pct={fastestGrower.pct} /> since 2025 Q1 ·{" "}
                {formatMoney(fastestGrower.company.byPeriod[firstPeriodId]?.amount ?? 0)} to {formatMoney(fastestGrower.company.byPeriod[periodId]?.amount ?? 0)}
              </>
            ) : (
              "No comparable growth ranking in this view"
            )
          }
        />
      </section>

      <CompaniesTable
        companies={compactCompanies}
        periods={snapshot.periods}
        latestPeriodId={snapshot.latestPeriodId}
        initialScope={validScope}
        initialSort={validSort}
        initialPeriod={periodId}
      />
    </main>
  );
}

import Link from "next/link";
import { Suspense } from "react";
import { CompanyTrendsChart, type CompanyTrendSeries } from "@/components/company-trends-chart";
import { CompareBoard } from "@/components/compare-board";
import { Delta } from "@/components/delta";
import { FilterSelect } from "@/components/filter-select";
import { HomeLeaderboard, type LeaderboardRow } from "@/components/home-leaderboard";
import { LoadingState } from "@/components/loading-state";
import { QuarterChart } from "@/components/quarter-chart";
import { companyGrowthPct } from "@/lib/comparability";
import { directoryQuarterCongressCount, overviewCongressCount } from "@/lib/counts";
import { homepageDevelopments } from "@/lib/developments";
import { evidence, issues, positionedOrgs } from "@/lib/evidence";
import { formatCompactMoney, SCOPE_OPTIONS, scopeLabel } from "@/lib/format";
import { scopeParam, withQuery } from "@/lib/query";
import {
  buildHref,
  companiesInScope,
  periodLabel,
  previousPeriodId,
  resolvePeriod,
  resolveScope,
  snapshot,
  totalFor,
  yoyPeriodId,
} from "@/lib/snapshot";
import { MAJOR_AI_COMPANIES } from "@/lib/watchlist";

export const metadata = {
  title: "Overview · Lobbied",
  description: "Who is lobbying Congress on AI. Federal filings that mention AI and report House or Senate contact.",
};

export default function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; scope?: string }>;
}) {
  return (
    <Suspense fallback={<LoadingState label="Loading quarterly totals…" />}>
      <HomeContent searchParams={searchParams} />
    </Suspense>
  );
}

function pctChange(now: number, before: number | undefined) {
  if (before == null || before <= 0) return null;
  return ((now - before) / before) * 100;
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
  const current = totalFor("ai", periodId, scope);
  const priorId = previousPeriodId(periodId);
  const yoyId = yoyPeriodId(periodId);
  const prior = priorId ? totalFor("ai", priorId, scope) : undefined;
  const yoy = yoyId ? totalFor("ai", yoyId, scope) : undefined;
  const congressAmount = current?.congressAmount ?? 0;
  const congressCount = overviewCongressCount(periodId, scope);
  const qoqPct = pctChange(congressAmount, prior?.congressAmount);
  const yoyPct = pctChange(congressAmount, yoy?.congressAmount);
  const directoryCount = directoryQuarterCongressCount(periodId, scope);
  const directoryHref = withQuery("/companies", {
    period: periodId,
    scope: scopeParam(scope),
  });
  const filingsHref = withQuery("/filings", {
    period: periodId,
    scope: scopeParam(scope),
  });
  const methodHref = withQuery("/method", {
    period: periodId,
    scope: scopeParam(scope),
  });

  const chartPoints = snapshot.periods.map((period) => ({
    periodId: period.id,
    label: period.label,
    amount: totalFor("ai", period.id, scope)?.congressAmount ?? 0,
    href: buildHref("/", { period: period.id, scope }),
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

  const leaderboard: LeaderboardRow[] = congressInPeriod.map(({ company, entry }) => ({
    slug: company.slug,
    name: company.name,
    amount: entry.amount,
    qoqPct: companyGrowthPct(company, priorId, periodId),
    yoyPct: companyGrowthPct(company, yoyId, periodId),
    spark: snapshot.periods.map((period) => company.byPeriod[period.id]?.amount ?? 0),
  }));

  const majorCompanySeries: CompanyTrendSeries[] = MAJOR_AI_COMPANIES.flatMap((item) => {
    const company = snapshot.companies.find((entry) => entry.slug === item.slug);
    if (!company) return [];
    return [
      {
        slug: company.slug,
        name: item.name,
        color: item.color,
        points: snapshot.periods.map((period) => {
          const entry = company.byPeriod[period.id];
          return {
            periodId: period.id,
            label: period.label,
            amount: entry?.amount ?? 0,
            reported: Boolean(entry),
          };
        }),
      },
    ];
  });

  const developments = homepageDevelopments(periodId, scope);
  const defaultOrgs = ["openai", "anthropic", "google", "meta-platforms", "microsoft", "nvidia"];
  const disagreeIssues = issues.filter((issue) => {
    const stances = new Set(
      defaultOrgs
        .map((slug) => evidence.latestPositions.find((position) => position.entity === slug && position.issue === issue.slug)?.stance)
        .filter((stance): stance is NonNullable<typeof stance> => Boolean(stance)),
    );
    return stances.has("support") && stances.has("oppose");
  }).slice(0, 4);
  const compareHref = withQuery("/compare", {
    orgs: defaultOrgs.join(","),
    issues: disagreeIssues.map((issue) => issue.slug).join(","),
  });

  return (
    <main className="page-shell gap-8">
      <section className="flex flex-col gap-4 border-b border-border pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-2">
          <h1 className="font-heading text-[2rem] leading-[1.02] font-extrabold sm:text-[2.75rem]">
            Who’s lobbying Congress on AI?
          </h1>
          <p className="text-[15px] leading-6 text-muted-foreground">
            We track federal filings that mention AI and report contact with the House or Senate.
          </p>
        </div>
        {hasData ? (
          <div className="flex flex-col gap-3 sm:flex-row">
            <FilterSelect
              label="Quarter"
              value={periodId}
              options={snapshot.periods.map((period) => ({
                value: period.id,
                label: period.label,
                href: buildHref("/", { period: period.id, scope }),
              }))}
            />
            <FilterSelect
              label="Organizations"
              value={scope}
              options={SCOPE_OPTIONS.map((option) => ({
                value: option.id,
                label: option.label,
                href: buildHref("/", { period: periodId, scope: option.id }),
              }))}
            />
          </div>
        ) : null}
      </section>

      {!hasData ? (
        <p className="text-sm text-muted-foreground">
          The lobbying snapshot has not been built. Run the ingest and snapshot scripts, then reload this page.
        </p>
      ) : (
        <>
          <section className="grid gap-8 border-b border-border pb-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-10">
            <div className="flex flex-col justify-between gap-5">
              <div>
                <p className="text-sm text-muted-foreground">Total lobbying spending by AI filers</p>
                <p className="mt-2 font-heading text-5xl leading-none font-extrabold tracking-tight tabular-nums sm:text-6xl">
                  {formatCompactMoney(congressAmount)}
                </p>
                <p className="mt-3 text-sm text-foreground">{congressCount.label}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {periodLabel(periodId)}
                  {qoqPct != null ? (
                    <>
                      {" · "}
                      <Delta pct={qoqPct} /> vs prior quarter
                    </>
                  ) : (
                    " · first quarter in the snapshot"
                  )}
                  {yoyPct != null ? (
                    <>
                      {" · "}
                      <Delta pct={yoyPct} /> YoY
                    </>
                  ) : null}
                </p>
              </div>
              <div className="space-y-2 text-sm leading-6 text-muted-foreground">
                <p>
                  Figures cover all lobbying issues for organizations whose filings mention AI and report House or Senate contact. Federal reports don’t break spending down by issue.
                </p>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  <Link href={methodHref} className="font-medium text-primary underline-offset-2 hover:underline">
                    How we count
                  </Link>
                  <Link href={filingsHref} className="font-medium text-primary underline-offset-2 hover:underline">
                    Search raw filings
                  </Link>
                </div>
              </div>
            </div>
            <div>
              <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                <h2 className="text-sm font-medium text-foreground">Quarterly lobbying total</h2>
                <p className="text-xs text-muted-foreground">{scopeLabel(scope)} contacting Congress</p>
              </div>
              <QuarterChart values={chartPoints} selectedPeriodId={periodId} />
            </div>
          </section>

          <section className="space-y-3 border-b border-border pb-8">
            <div>
              <h2 className="font-heading text-2xl font-extrabold">What changed</h2>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                Dated developments from sourced records. Policy dates are the dates of statements or legislative action.
                Reporting periods are lobbying quarters. Timing is not evidence that one development caused another.
              </p>
            </div>
            {developments.length === 0 ? (
              <p className="text-sm text-muted-foreground">No sourced developments match this view.</p>
            ) : (
              <ol className="divide-y divide-border">
                {developments.map((item) => (
                  <li key={item.id} className="py-3">
                    <p className="text-xs text-muted-foreground">
                      {item.dateKind === "policy" ? "Policy date" : "Reporting period"} · {item.dateKind === "policy" ? item.date : periodLabel(item.date)}
                    </p>
                    <Link href={item.href} className="mt-1 block font-medium underline-offset-2 hover:underline">
                      {item.title}
                    </Link>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">{item.detail}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{item.sourceLabel}</p>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="space-y-3 border-b border-border pb-8">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="font-heading text-2xl font-extrabold">Company leaderboard</h2>
                <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                  Ranked by quarterly all-issue lobbying totals in {periodLabel(periodId)}, counting filings that
                  discuss AI and report contact with the House or Senate. Chamber badges, trailing totals, and longer
                  comparisons stay on the directory and company profiles.
                </p>
              </div>
              <Link href={directoryHref} className="text-sm font-medium text-primary underline-offset-2 hover:underline">
                {directoryCount.label} in {periodLabel(periodId)}
              </Link>
            </div>
            <HomeLeaderboard rows={leaderboard} periodLabel={periodLabel(periodId)} />
          </section>

          <section className="space-y-3 border-b border-border pb-8">
            <div>
              <h2 className="font-heading text-2xl font-extrabold">Major AI companies over time</h2>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                Quarterly all-issue lobbying totals for OpenAI, Google, Anthropic, SpaceX, Meta, Amazon, Nvidia, and
                Microsoft, in quarters when their filings discussed AI, from 2025 Q1 through{" "}
                {periodLabel(snapshot.latestPeriodId)}. SpaceX’s filings first discuss AI in 2026 Q2. A missing filing
                is not the same as a reported zero.
              </p>
            </div>
            <CompanyTrendsChart
              periods={snapshot.periods}
              series={majorCompanySeries}
              selectedPeriodId={periodId}
            />
          </section>

          <section className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="font-heading text-2xl font-extrabold">Where companies disagree</h2>
                <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                  Issues where the selected companies have documented support and documented opposition. A blank cell
                  is missing evidence, not a position.
                </p>
              </div>
              <Link href={compareHref} className="text-sm font-medium text-primary underline-offset-2 hover:underline">
                Full comparison
              </Link>
            </div>
            {disagreeIssues.length === 0 ? (
              <p className="text-sm text-muted-foreground">No documented disagreements among the default companies in this snapshot.</p>
            ) : (
              <CompareBoard
                orgs={positionedOrgs()}
                issues={disagreeIssues}
                positions={evidence.latestPositions}
                initialSelected={defaultOrgs}
                compact
              />
            )}
          </section>
        </>
      )}
    </main>
  );
}

import Link from "next/link";
import { Suspense } from "react";
import { CompanyIdentity } from "@/components/company-logo";
import { CompanyTrendsChart, type CompanyTrendSeries } from "@/components/company-trends-chart";
import { Delta } from "@/components/delta";
import { FilingSearch } from "@/components/filing-search";
import { FilterSelect } from "@/components/filter-select";
import { LoadingState } from "@/components/loading-state";
import { QuarterChart } from "@/components/quarter-chart";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCompactMoney, formatMoney, SCOPE_OPTIONS, scopeLabel } from "@/lib/format";
import {
  buildHref,
  companiesInScope,
  filingsForPeriod,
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
  description: "Who is lobbying Congress on AI. Federal filings that mention AI and report contact with the House or Senate.",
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

function orgCountLabel(scope: ReturnType<typeof resolveScope>, count: number) {
  const noun =
    scope === "tech-company"
      ? count === 1
        ? "tech company or venture firm"
        : "tech companies and venture firms"
      : count === 1
        ? "organization"
        : "organizations";
  return `${count.toLocaleString()} ${noun}`;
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
  const congressClients = current?.congressClientCount ?? 0;
  const qoqPct = pctChange(congressAmount, prior?.congressAmount);
  const yoyPct = pctChange(congressAmount, yoy?.congressAmount);
  const filings = filingsForPeriod(periodId, scope);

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

  const topSpender = congressInPeriod[0];
  const firstPeriodId = snapshot.periods[0]?.id ?? "";
  const selectedIndex = snapshot.periods.findIndex((period) => period.id === periodId);
  const trailingWindow = snapshot.periods.slice(Math.max(0, selectedIndex - 3), selectedIndex + 1);
  const trailingThroughSelected = (company: (typeof congressInPeriod)[number]["company"]) =>
    trailingWindow.reduce((sum, period) => sum + (company.byPeriod[period.id]?.amount ?? 0), 0);

  const fastestMover = [...congressInPeriod]
    .map(({ company, entry }) => {
      if (entry.amount < 250_000 || periodId === firstPeriodId) return null;
      const growthPct =
        periodId === snapshot.latestPeriodId
          ? company.periodGrowthPct
          : company.firstAmount > 0
            ? ((entry.amount - company.firstAmount) / company.firstAmount) * 100
            : null;
      if (growthPct == null) return null;
      return {
        company,
        amount: entry.amount,
        firstAmount: company.firstAmount,
        growthPct,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => b.growthPct - a.growthPct)[0];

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
                <p className="text-sm text-muted-foreground">Total lobbying spending</p>
                <p className="mt-2 font-heading text-5xl leading-none font-extrabold tracking-tight tabular-nums sm:text-6xl">
                  {formatCompactMoney(congressAmount)}
                </p>
                <p className="mt-3 text-sm text-foreground">{orgCountLabel(scope, congressClients)}</p>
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
                  Each dollar figure is the organization’s total lobbying spending on every issue that quarter.
                  Federal reports do not split dollars by issue.
                </p>
                <p>
                  Broader total, including organizations whose AI filings did not report House or Senate contact:{" "}
                  <span className="font-medium text-foreground tabular-nums">
                    {formatCompactMoney(current?.amount ?? 0)}
                  </span>{" "}
                  across {(current?.clientCount ?? 0).toLocaleString()} organizations.
                </p>
                <Link href="/method" className="font-medium text-primary underline-offset-2 hover:underline">
                  How we count
                </Link>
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

          <section className="grid gap-6 border-b border-border pb-8 sm:grid-cols-2">
            <div>
              <p className="text-sm text-muted-foreground">Largest spender · {periodLabel(periodId)}</p>
              <div className="mt-2">
                {topSpender ? (
                  <CompanyIdentity
                    slug={topSpender.company.slug}
                    name={topSpender.company.name}
                    href={`/companies/${topSpender.company.slug}`}
                    size="md"
                    nameClassName="font-heading text-xl font-extrabold"
                  />
                ) : (
                  <p className="font-heading text-xl font-extrabold">—</p>
                )}
              </div>
              {topSpender ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  <span className="font-semibold text-foreground tabular-nums">
                    {formatMoney(topSpender.entry.amount)}
                  </span>{" "}
                  this quarter · {formatCompactMoney(trailingThroughSelected(topSpender.company))} trailing 4 quarters through {periodLabel(periodId)}
                </p>
              ) : null}
            </div>
            <div>
              <p className="text-sm text-muted-foreground">
                Fastest-growing since {periodLabel(firstPeriodId)} · at least $250K in {periodLabel(periodId)}
              </p>
              <div className="mt-2">
                {fastestMover ? (
                  <CompanyIdentity
                    slug={fastestMover.company.slug}
                    name={fastestMover.company.name}
                    href={`/companies/${fastestMover.company.slug}`}
                    size="md"
                    nameClassName="font-heading text-xl font-extrabold"
                  />
                ) : (
                  <p className="font-heading text-xl font-extrabold">—</p>
                )}
              </div>
              {fastestMover ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  <Delta pct={fastestMover.growthPct} /> since {periodLabel(firstPeriodId)}
                  {" · "}
                  <span className="tabular-nums">
                    {formatMoney(fastestMover.firstAmount)} to {formatMoney(fastestMover.amount)}
                  </span>
                </p>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">
                  No organization in this view has a comparable {periodLabel(firstPeriodId)} total and at least $250K in {periodLabel(periodId)}.
                </p>
              )}
            </div>
          </section>

          <section className="space-y-3">
            <div>
              <h2 className="font-heading text-2xl font-extrabold">Major AI companies over time</h2>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                Quarterly all-issue lobbying totals for OpenAI, Google, Anthropic, SpaceX, Meta, Amazon, Nvidia, and
                Microsoft, in quarters when their filings discussed AI, from 2025 Q1 through{" "}
                {periodLabel(snapshot.latestPeriodId)}. SpaceX’s filings first discuss AI in 2026 Q2.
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
                <h2 className="font-heading text-2xl font-extrabold">
                  Top {scopeLabel(scope).toLowerCase()} contacting Congress
                </h2>
                <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                  Ranked by quarterly all-issue lobbying totals in {periodLabel(periodId)}, counting filings that
                  discuss AI and report contact with the House or Senate.
                </p>
              </div>
              <Link href="/companies" className="text-sm font-medium text-primary underline-offset-2 hover:underline">
                Explore all {scopedCompanies.length} organizations
              </Link>
            </div>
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
                {congressInPeriod.slice(0, 10).map(({ company, entry }, idx) => (
                  <TableRow key={company.slug}>
                    <TableCell className="text-xs tabular-nums text-muted-foreground">{idx + 1}</TableCell>
                    <TableCell className="whitespace-normal">
                      <CompanyIdentity slug={company.slug} name={company.name} href={`/companies/${company.slug}`} />
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {entry.lobbiedHouse ? <Badge variant="outline">House</Badge> : null}
                        {entry.lobbiedSenate ? <Badge variant="outline">Senate</Badge> : null}
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{formatMoney(entry.amount)}</TableCell>
                    <TableCell className="hidden text-right tabular-nums text-muted-foreground sm:table-cell">
                      {formatCompactMoney(company.trailing4Amount)}
                    </TableCell>
                    <TableCell className="hidden text-right md:table-cell">
                      <Delta pct={company.periodGrowthPct} empty="Not comparable" />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>

          <section className="space-y-3">
            <div>
              <h2 className="font-heading text-2xl font-extrabold">AI filings in {periodLabel(periodId)}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Search the matched disclosures, then open an organization or the original LDA.gov filing.
              </p>
            </div>
            <FilingSearch
              filings={filings}
              emptyLabel={`No AI filings matched this view in ${periodLabel(periodId)}.`}
            />
          </section>

          <p className="text-sm text-muted-foreground">
            Latest snapshot covers {snapshot.periods.map((period) => period.label).join(", ")} and{" "}
            {snapshot.filingCount.toLocaleString()} AI-matched filings across{" "}
            {snapshot.companies.length.toLocaleString()} consolidated organizations.{" "}
            <Link href="/method" className="text-primary underline-offset-2 hover:underline">
              How the totals are built
            </Link>
            .
          </p>
        </>
      )}
    </main>
  );
}

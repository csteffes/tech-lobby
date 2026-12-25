import Link from "next/link";
import { Suspense } from "react";
import { PeriodNav } from "@/components/period-nav";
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
  formatMoney,
  previousPeriodId,
  resolvePeriod,
  snapshot,
  totalFor,
} from "@/lib/snapshot";

export default function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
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
  searchParams: Promise<{ period?: string }>;
}) {
  const params = await searchParams;
  const periodId = resolvePeriod(params.period);
  const priorId = previousPeriodId(periodId);
  const hasData = snapshot.filingCount > 0;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-8 sm:px-6">
      <section className="max-w-3xl space-y-3">
        <Badge variant="outline">LDA quarterly reports</Badge>
        <h1 className="font-heading text-4xl leading-tight tracking-tight sm:text-5xl">
          Quarterly lobbying totals for seven technology categories
        </h1>
        <p className="text-base leading-7 text-muted-foreground">
          Congress Tracker follows federal lobbying reports for artificial intelligence,
          semiconductors, cloud and data centers, cybersecurity, telecommunications,
          crypto, and autonomous vehicles. A filing reports one quarterly amount, so a
          client is counted at its full quarterly total whenever its issue text mentions
          the category.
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
          <PeriodNav periodId={periodId} basePath="/" />
          <section className="grid gap-4 md:grid-cols-2">
            {snapshot.categories.map((category) => {
              const total = totalFor(category.id, periodId);
              const prior = priorId ? totalFor(category.id, priorId) : undefined;
              const delta =
                total && prior && prior.amount > 0
                  ? ((total.amount - prior.amount) / prior.amount) * 100
                  : null;
              return (
                <Card key={category.id}>
                  <CardHeader>
                    <CardTitle className="font-heading text-2xl">
                      <Link href={`/categories/${category.id}?period=${periodId}`}>
                        {category.name}
                      </Link>
                    </CardTitle>
                    <CardDescription>{category.summary}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                      <div>
                        <p className="text-3xl font-semibold tracking-tight">
                          {formatMoney(total?.amount ?? 0)}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {total?.clientCount ?? 0} clients · {total?.filingCount ?? 0} filings
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Full quarterly client totals, not an issue-level split
                        </p>
                      </div>
                      {delta != null ? (
                        <p className="text-sm text-muted-foreground">
                          {delta >= 0 ? "+" : ""}
                          {delta.toFixed(0)}% vs prior quarter
                        </p>
                      ) : null}
                    </div>
                    <TrendBars categoryId={category.id} selectedPeriodId={periodId} />
                  </CardContent>
                </Card>
              );
            })}
          </section>
          <p className="text-sm text-muted-foreground">
            Latest snapshot covers {snapshot.periods.map((period) => period.label).join(", ")} and {snapshot.filingCount.toLocaleString()} matched filings.
            Category totals overlap when one filing discusses more than one technology.
            Retrieved {snapshot.retrievedAt ?? "date unavailable"} from{" "}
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

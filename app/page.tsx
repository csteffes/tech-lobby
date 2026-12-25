import Link from "next/link";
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

export default async function HomePage({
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
          Lobbying dollars behind seven technology fights
        </h1>
        <p className="text-base leading-7 text-muted-foreground">
          Congress Tracker follows federal lobbying reports for artificial intelligence,
          semiconductors, cloud and data centers, cybersecurity, telecommunications,
          crypto, and autonomous vehicles. Totals use the full quarterly amount on
          filings whose issue text matches a category.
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
                    <div className="flex items-end justify-between gap-4">
                      <div>
                        <p className="text-3xl font-semibold tracking-tight">
                          {formatMoney(total?.amount ?? 0)}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {total?.clientCount ?? 0} clients · {total?.filingCount ?? 0} filings
                        </p>
                      </div>
                      {delta != null ? (
                        <p className="text-sm text-muted-foreground">
                          {delta >= 0 ? "+" : ""}
                          {delta.toFixed(0)}% vs prior quarter
                        </p>
                      ) : null}
                    </div>
                    <TrendBars categoryId={category.id} />
                  </CardContent>
                </Card>
              );
            })}
          </section>
          <p className="text-sm text-muted-foreground">
            Latest snapshot covers {snapshot.filingCount.toLocaleString()} matched filings.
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

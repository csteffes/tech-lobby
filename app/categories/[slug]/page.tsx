import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { FilingSearch } from "@/components/filing-search";
import { PeriodNav } from "@/components/period-nav";
import { TrendBars } from "@/components/trend-bars";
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
  formatMoney,
  periodLabel,
  resolvePeriod,
  snapshot,
  totalFor,
} from "@/lib/snapshot";

export default function CategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ period?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-6xl px-4 py-8 text-sm text-muted-foreground sm:px-6">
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
  searchParams: Promise<{ period?: string }>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const category = snapshot.categories.find((item) => item.id === slug);
  if (!category) notFound();

  const periodId = resolvePeriod(query.period);
  const total = totalFor(category.id, periodId);
  const clients = snapshot.clients
    .filter((client) => client.categoryId === category.id && client.periodId === periodId)
    .slice(0, 15);
  const filings = snapshot.filings.filter(
    (filing) => filing.periodId === periodId && filing.categories.includes(category.id),
  );

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div className="space-y-2">
        <Link href={`/?period=${periodId}`} className="text-sm text-muted-foreground hover:text-foreground">
          Back to overview
        </Link>
        <h1 className="font-heading text-4xl tracking-tight">{category.name}</h1>
        <p className="max-w-3xl text-muted-foreground">{category.summary}</p>
      </div>

      <PeriodNav periodId={periodId} basePath={`/categories/${category.id}`} />

      <section className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>Client lobbying total</CardDescription>
            <CardTitle className="text-3xl">{formatMoney(total?.amount ?? 0)}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Clients</CardDescription>
            <CardTitle className="text-3xl">{total?.clientCount ?? 0}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Matched filings</CardDescription>
            <CardTitle className="text-3xl">{total?.filingCount ?? 0}</CardTitle>
          </CardHeader>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Quarterly trend</CardTitle>
          <CardDescription>
            {periodLabel(periodId)} uses each matching client&apos;s full quarterly lobbying
            amount. A client that also lobbied on other issues is counted in full.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TrendBars categoryId={category.id} selectedPeriodId={periodId} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Top clients</CardTitle>
          <CardDescription>
            Ranked by the client&apos;s quarterly lobbying total after amendments and
            in-house versus outside-firm amounts are reconciled.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {clients.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No clients matched this category in {periodLabel(periodId)}.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Client</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead className="hidden sm:table-cell">Basis</TableHead>
                  <TableHead className="hidden sm:table-cell">Filings</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {clients.map((client, index) => (
                  <TableRow key={`${client.clientName}-${index}`}>
                    <TableCell className="whitespace-normal font-medium">{client.clientName}</TableCell>
                    <TableCell>{formatMoney(client.amount)}</TableCell>
                    <TableCell className="hidden sm:table-cell text-muted-foreground">
                      {client.basis === "expenses" ? "In-house expenses" : "Outside-firm income"}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">{client.filingCount}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Filings</CardTitle>
          <CardDescription>
            Open a client name to read the original disclosure on LDA.gov.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FilingSearch
            filings={filings}
            emptyLabel={`No filings matched this category in ${periodLabel(periodId)}.`}
          />
        </CardContent>
      </Card>
    </main>
  );
}

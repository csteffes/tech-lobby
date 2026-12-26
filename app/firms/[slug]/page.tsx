import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { CompanyIdentity } from "@/components/company-logo";
import { FilingSearch } from "@/components/filing-search";
import { TrendBars } from "@/components/trend-bars";
import { PageHeading, Pill, Stat } from "@/components/ui-bits";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { billBySlug, billLabel, stageLabel } from "@/lib/congress";
import { issueName, outcomeLabel } from "@/lib/evidence";
import { filingsForFirm, firmBySlug, firmsForScope, objectivesForFirm } from "@/lib/firms";
import { formatCompactMoney, formatMoney, orgTypeLabel } from "@/lib/format";
import { periodLabel, snapshot } from "@/lib/snapshot";
import { LoadingState } from "@/components/loading-state";

export function generateStaticParams() {
  return firmsForScope("all").map((firm) => ({ slug: firm.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const firm = firmBySlug(slug);
  return {
    title: firm ? `${firm.name} · Lobbied` : "Lobbying firm · Lobbied",
  };
}

export default function FirmPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={<LoadingState label="Loading firm profile…" />}>
      <FirmContent params={params} />
    </Suspense>
  );
}

async function FirmContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const firm = firmBySlug(slug);
  if (!firm) notFound();

  const filings = filingsForFirm(firm.name);
  const objectives = objectivesForFirm(firm);
  const latest = periodLabel(snapshot.latestPeriodId);
  const trend = snapshot.periods.map((period) => ({
    periodId: period.id,
    label: period.label,
    amount: firm.byPeriod[period.id]?.income ?? 0,
  }));
  const periodLabels = Object.fromEntries(snapshot.periods.map((period) => [period.id, period.label]));

  return (
    <main className="page-shell gap-6">
      <Link href="/firms" className="text-sm text-muted-foreground hover:text-foreground">
        ← All lobbying firms
      </Link>
      <PageHeading eyebrow="Outside lobbying firm" title={firm.name}>
        Reported income on filings that discuss AI, from 2025 Q1 through {latest}. Each amount covers every issue
        in that quarter&apos;s filing.
      </PageHeading>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Reported income" value={formatCompactMoney(firm.income)} note="All issues, AI-matched filings" />
        <Stat label="Clients" value={firm.clientCount} note={`${firm.filingCount} filings`} />
        <Stat
          label="This quarter"
          value={formatCompactMoney(firm.latestIncome)}
          note={`${firm.latestClientCount} clients in ${latest}`}
        />
        <Stat
          label="Clients kept"
          value={firm.priorClientCount > 0 ? `${firm.retainedClients} of ${firm.priorClientCount}` : "—"}
          note="Prior-quarter clients who filed again with this firm"
        />
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Quarterly reported income</CardTitle>
          <CardDescription>
            Sum of income the firm reported for clients whose filings discuss AI. This is not added to those
            clients&apos; in-house expense totals.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TrendBars values={trend} selectedPeriodId={snapshot.latestPeriodId} showValues />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Clients represented</CardTitle>
          <CardDescription>
            Organizations that hired this firm on a filing that discusses AI. Income is the firm&apos;s reported fee.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {firm.clients.length === 0 ? (
            <p className="text-sm text-muted-foreground">No clients are recorded for this firm.</p>
          ) : (
            <>
              <ul className="grid gap-3 md:hidden">
                {firm.clients.map((client) => (
                  <li key={client.slug} className="rounded-lg border p-3">
                    <CompanyIdentity slug={client.slug} name={client.name} href={`/companies/${client.slug}`} size="sm" />
                    <p className="mt-2 text-sm font-semibold tabular-nums">{formatMoney(client.income)}</p>
                    <p className="text-xs text-muted-foreground">
                      {client.filingCount} filings · {client.periods} quarters · {orgTypeLabel(client.orgType)}
                    </p>
                  </li>
                ))}
              </ul>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Client</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead className="text-right">Reported income</TableHead>
                      <TableHead className="text-right">Filings</TableHead>
                      <TableHead className="text-right">Quarters</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {firm.clients.map((client) => (
                      <TableRow key={client.slug}>
                        <TableCell className="whitespace-normal">
                          <CompanyIdentity
                            slug={client.slug}
                            name={client.name}
                            href={`/companies/${client.slug}`}
                            size="sm"
                          />
                        </TableCell>
                        <TableCell className="text-muted-foreground">{orgTypeLabel(client.orgType)}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatMoney(client.income)}</TableCell>
                        <TableCell className="text-right tabular-nums">{client.filingCount}</TableCell>
                        <TableCell className="text-right tabular-nums">{client.periods}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>What the filings can say about results</CardTitle>
          <CardDescription>
            These records show activity and later public outcomes. They do not show that the firm caused a result.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 text-sm leading-6">
          <div>
            <h3 className="font-semibold">Client continuity</h3>
            <p className="text-muted-foreground">
              {firm.priorClientCount > 0
                ? `${firm.retainedClients} of ${firm.priorClientCount} clients from the prior quarter filed again with ${firm.name} in ${latest}. A renewed contract is not a policy win.`
                : "This firm has no prior-quarter client list to compare."}
            </p>
          </div>

          <div>
            <h3 className="font-semibold">Bills named in the firm&apos;s filings</h3>
            {firm.bills.length === 0 ? (
              <p className="text-muted-foreground">
                None of this firm&apos;s AI filings name a 119th Congress bill tracked on this site.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {firm.bills.map((billSlug) => {
                  const bill = billBySlug(billSlug);
                  return (
                    <li key={billSlug} className="flex flex-wrap items-center gap-2">
                      <Link href={`/bills/${billSlug}`} className="font-medium underline-offset-2 hover:underline">
                        {billLabel(billSlug)}
                      </Link>
                      {bill ? <Pill>{stageLabel(bill.stage)}</Pill> : null}
                      {bill?.title ? <span className="text-muted-foreground">{bill.title}</span> : null}
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="mt-2 text-muted-foreground">
              A bill named in a filing means the firm reported lobbying that mentioned it. The bill&apos;s later
              stage is the public record, not a score for the firm.
            </p>
          </div>

          <div>
            <h3 className="font-semibold">Documented requests by clients</h3>
            {objectives.length === 0 ? (
              <p className="text-muted-foreground">
                No curated policy request on this site is tied to a client this firm represented.
              </p>
            ) : (
              <ul className="mt-2 space-y-3">
                {objectives.map(({ objective, requesterName, requesterHref, represented }) => (
                  <li key={objective.id} className="rounded-lg border p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {requesterHref ? (
                        <Link href={requesterHref} className="font-medium hover:underline">
                          {requesterName}
                        </Link>
                      ) : (
                        <span className="font-medium">{requesterName}</span>
                      )}
                      <Pill
                        tone={
                          objective.textOutcome === "adopted"
                            ? "good"
                            : objective.textOutcome === "rejected"
                              ? "bad"
                              : "neutral"
                        }
                      >
                        {outcomeLabel(objective.textOutcome)}
                      </Pill>
                      <span className="text-xs text-muted-foreground">{issueName(objective.issue)}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {firm.name} represented{" "}
                      {represented.map((client, index) => (
                        <span key={client.slug}>
                          {index > 0 ? ", " : ""}
                          <Link href={`/companies/${client.slug}`} className="underline-offset-2 hover:underline">
                            {client.name}
                          </Link>
                          {client.role === "supporter" ? " (listed as a supporter)" : ""}
                        </span>
                      ))}
                      .
                    </p>
                    <p className="mt-1">
                      <Link href={`/objectives/${objective.id}`} className="underline-offset-2 hover:underline">
                        {objective.request}
                      </Link>
                    </p>
                    <p className="mt-1 text-muted-foreground">{objective.outcomeSummary}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{objective.causation}</p>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-muted-foreground">
              These requests belong to the client. The curated sample is not every request the client made, and it
              does not say the firm produced the outcome.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Filings ({filings.length})</CardTitle>
          <CardDescription>AI-matched disclosures filed by {firm.name}.</CardDescription>
        </CardHeader>
        <CardContent>
          <FilingSearch
            filings={filings}
            emptyLabel="No filings match that search."
            periodLabels={periodLabels}
          />
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Chambers contacted: {firm.lobbiedHouse ? "House" : "House not listed"}
        {firm.lobbiedSenate ? ", Senate" : ", Senate not listed"}. {firm.quarters} quarters with a filing.
      </p>
    </main>
  );
}

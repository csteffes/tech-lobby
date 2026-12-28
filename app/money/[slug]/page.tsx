import { researchMetadata } from "@/lib/research-card";
import { ExactValue } from "@/components/exact-value";
import Link from "next/link";
import { RecordLinks } from "@/components/nonprofit-links";
import { CycleLinks, EarlyReports } from "../filing-status";
import { electionCycle, electionLinksForCommittee, electionMoney, receiptCommittees } from "@/lib/nonprofit-election";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { FollowButton } from "@/components/follow-button";
import { PartyMark } from "@/components/party-mark";
import { PageHeading, Pill, SourceLink, Stat } from "@/components/ui-bits";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDay, legislators } from "@/lib/congress";
import { campaignData, cycleLabel, cycleQuery, employerName, entityName, seatLabel, superPacBySlug, transactionDates } from "@/lib/fec";
import { formatCompactMoney, formatMoney } from "@/lib/format";
import { LoadingState } from "@/components/loading-state";
import { ReceiptSources } from "@/components/receipt-sources";
import coverage from "@/data/fec-coverage.json";

function balance(value?: number | null) {
  return value == null ? "Not reported" : (
    <ExactValue detail={electionMoney(value)}>{formatCompactMoney(value)}</ExactValue>
  );
}

const memberByFec = new Map(legislators.flatMap((person) => person.fec.map((id) => [id, person] as const)));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  return researchMetadata("money", (await params).slug);
}

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ cycle?: string | string[] }> };

export default function SuperPacPage(props: Props) {
  return (
    <Suspense fallback={<LoadingState label="Loading committee…" />}>
      <SuperPacContent {...props} />
    </Suspense>
  );
}

async function SuperPacContent({ params, searchParams }: Props) {
  const { slug } = await params;
  const fec = campaignData((await searchParams).cycle);
  if (!fec) notFound();
  const query = cycleQuery(fec.cycle);
  const filingUrls: Record<string, string> = fec.cycle === coverage.cycle ? coverage.filingUrls : {};
  const pac = superPacBySlug(slug, fec);
  if (!pac) notFound();

  const spending = fec.independentExpenditures.filter((item) => item.committee === slug);
  const nonprofitReceipts = fec.cycle === electionCycle && receiptCommittees.some(({ committee }) => committee.committeeId === pac.committeeId);
  const donors = fec.superPacReceipts.filter((item) => item.committee === slug);
  const fundedBy = fec.superPacReceipts.filter((item) => item.fromEntity === slug);
  const support = spending.filter((s) => s.side === "support").reduce((sum, s) => sum + s.amount, 0);
  const oppose = spending.filter((s) => s.side === "oppose").reduce((sum, s) => sum + s.amount, 0);
  const gap = pac.independentExpenditures == null ? 0 : pac.independentExpenditures - pac.itemizedIndependentExpenditures;

  return (
    <main className="page-shell gap-6">
      <div className="space-y-2">
        <Link href={"/money" + query} className="text-sm text-muted-foreground hover:text-foreground">
          ← Campaign money
        </Link>
        <PageHeading eyebrow={`Super PAC · FEC ${pac.committeeId}`} title={pac.name}>
          Independent-expenditure committee. The {cycleLabel(fec.cycle)} summary covers activity through {formatDay(pac.through)}.{" "}
          <SourceLink href={pac.url}>FEC committee page</SourceLink>
        </PageHeading>
        <CycleLinks cycle={fec.cycle} path={`/money/${slug}`} />
        <FollowButton kind="org" slug={pac.slug} name={pac.name} />
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Raised" value={balance(pac.receipts)} note="FEC committee summary" />
        <Stat label="Spent for candidates" value={balance(support)} note="Regular Schedule E" />
        <Stat label="Spent against candidates" value={balance(oppose)} note="Regular Schedule E" />
        <Stat label="Cash on hand" value={balance(pac.cashOnHand)} note={formatDay(pac.through)} />
      </section>

      <RecordLinks heading="Related nonprofit records" links={electionLinksForCommittee(pac.committeeId, fec.cycle)} />

      {Math.abs(gap) >= 0.005 ? (
        <p className="rounded-lg border border-border bg-muted px-3 py-2 text-xs leading-5 text-muted-foreground">
          The committee&apos;s summary reports {formatMoney(pac.independentExpenditures ?? 0)} in independent
          expenditures, while itemized records add to {formatMoney(pac.itemizedIndependentExpenditures)}. The
          difference is under review.
        </p>
      ) : null}

      <EarlyReports rows={fec.provisionalExpenditures.filter(item => item.committee === slug)} />

      {fundedBy.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Money this committee gave to other tracked committees</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2 text-sm">
            {fundedBy.map((item) => (
              <Link key={item.committeeId} href={`/money/${item.committee}${query}`} className="rounded-lg border border-border px-3 py-1.5">
                {entityName(item.committee)} · {formatMoney(item.amount)}
              </Link>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Itemized receipts</CardTitle>
          <CardDescription>
            Regular filings checked against the {formatDay(transactionDates(fec).receipts)} FEC summaries include reported in-kind support.
            Transfers from other tracked committees are marked.
            {nonprofitReceipts && (
              <>{" "}Review <Link className="text-primary" href="/nonprofits/public-first-action#election">Public First Action’s Schedule A records</Link> separately from the Public First super PAC.</>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Received from</TableHead>
                <TableHead className="hidden sm:table-cell">Last receipt</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {donors.map((item) => (
                <TableRow key={item.contributor}>
                  <TableCell className="whitespace-normal">
                    {item.fromEntity && item.kind === "tracked-committee" ? (
                      <Link className="font-medium text-primary hover:underline" href={"/money/" + item.fromEntity + query}>{entityName(item.fromEntity)}</Link>
                    ) : nonprofitReceipts && item.contributor === "Public First Action" ? (
                      <Link href="/nonprofits/public-first-action#election" className="font-medium text-primary hover:underline">{item.contributor}</Link>
                    ) : <span className="font-medium">{item.contributor}</span>}
                    <span className="block text-xs text-muted-foreground">
                      {item.kind === "tracked-committee" ? "Transfer from a tracked committee" : item.kind === "individual" ? employerName(item.employer) ?? "Individual" : "Organization"}
                    </span>
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground sm:table-cell">{formatDay(item.last)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    <ReceiptSources receipt={item}>{electionMoney(item.amount)}</ReceiptSources>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Candidates supported or opposed</CardTitle>
          <CardDescription>Regular Schedule E reports through {formatDay(pac.through)}. Each row uses the latest version of each filing.</CardDescription>
        </CardHeader>
        <CardContent>
          {spending.length === 0 ? (
            <p className="text-sm text-muted-foreground">The committee reported no independent spending through {formatDay(pac.through)}.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Candidate</TableHead>
                  <TableHead>Side</TableHead>
                  <TableHead className="hidden sm:table-cell">Dates</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {spending.map((item) => {
                  const member = item.candidateId ? memberByFec.get(item.candidateId) : undefined;
                  return (
                    <TableRow key={`${item.candidateId}-${item.side}-${item.candidate}`}>
                      <TableCell className="whitespace-normal">
                        <span className="inline-flex items-center gap-2">
                          <PartyMark party={member?.party ?? item.party} />
                          {member ? (
                            <Link href={`/people/${member.slug}`} className="font-medium underline-offset-2 hover:underline">
                              {member.name}
                            </Link>
                          ) : (
                            <span className="font-medium">{item.candidate}</span>
                          )}
                        </span>
                        <span className="block text-xs text-muted-foreground">{seatLabel(item)}</span>
                        <details className="text-xs text-muted-foreground">
                          <summary className="cursor-pointer">Schedule E · {item.reports.length} {item.reports.length === 1 ? "report" : "reports"}</summary>
                          <span className="flex flex-wrap gap-2">
                            {item.reports.map(file => <SourceLink key={file} href={filingUrls[file] ?? `https://www.fec.gov/data/filings/?committee_id=${pac.committeeId}&file_number=${file}`}>{file}</SourceLink>)}
                          </span>
                        </details>
                      </TableCell>
                      <TableCell>
                        <Pill tone={item.side === "support" ? "good" : "bad"}>{item.side === "support" ? "For" : "Against"}</Pill>
                      </TableCell>
                      <TableCell className="hidden text-xs text-muted-foreground sm:table-cell">
                        {formatDay(item.first)} – {formatDay(item.last)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <SourceLink href={item.sourceUrl}>{electionMoney(item.amount)}</SourceLink>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </main>
  );
}

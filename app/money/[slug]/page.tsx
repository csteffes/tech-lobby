import { researchMetadata } from "@/lib/research-card";
import { ExactValue } from "@/components/exact-value";
import Link from "next/link";
import { RecordLinks } from "@/components/nonprofit-links";
import { electionLinksForCommittee, electionMoney, receiptCommittees } from "@/lib/nonprofit-election";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { FollowButton } from "@/components/follow-button";
import { PartyMark } from "@/components/party-mark";
import { PageHeading, Pill, SourceLink, Stat } from "@/components/ui-bits";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDay, legislators } from "@/lib/congress";
import { employerName, entityName, fec, seatLabel, superPacBySlug } from "@/lib/fec";
import { formatCompactMoney, formatMoney } from "@/lib/format";
import { LoadingState } from "@/components/loading-state";

function balance(value?: number | null) {
  return value == null ? "Not reported" : (
    <ExactValue detail={electionMoney(value)}>{formatCompactMoney(value)}</ExactValue>
  );
}

const memberByFec = new Map(legislators.flatMap((person) => person.fec.map((id) => [id, person] as const)));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  return researchMetadata("money", (await params).slug);
}

export default function SuperPacPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={<LoadingState label="Loading committee…" />}>
      <SuperPacContent params={params} />
    </Suspense>
  );
}

async function SuperPacContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const pac = superPacBySlug(slug);
  if (!pac) notFound();

  const spending = fec.independentExpenditures.filter((item) => item.committee === slug);
  const nonprofitReceipts = receiptCommittees.some(({ committee }) => committee.committeeId === pac.committeeId);
  const donors = fec.superPacReceipts.filter((item) => item.committee === slug);
  const fundedBy = fec.superPacReceipts.filter((item) => item.fromEntity === slug);
  const support = spending.filter((s) => s.side === "support").reduce((sum, s) => sum + s.amount, 0);
  const oppose = spending.filter((s) => s.side === "oppose").reduce((sum, s) => sum + s.amount, 0);
  const gap = pac.independentExpenditures == null ? 0 : pac.independentExpenditures - pac.itemizedIndependentExpenditures;

  return (
    <main className="page-shell gap-6">
      <div className="space-y-2">
        <Link href="/money" className="text-sm text-muted-foreground hover:text-foreground">
          ← Campaign money
        </Link>
        <PageHeading eyebrow={`Super PAC · FEC ${pac.committeeId}`} title={pac.name}>
          Independent-expenditure committee. Figures cover the 2025–26 cycle through {formatDay(pac.through)}.{" "}
          <SourceLink href={pac.url}>FEC committee page</SourceLink>
        </PageHeading>
        <FollowButton kind="org" slug={pac.slug} name={pac.name} />
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Raised" value={balance(pac.receipts)} note="FEC committee summary" />
        <Stat label="Spent for candidates" value={balance(support)} note="Itemized" />
        <Stat label="Spent against candidates" value={balance(oppose)} note="Itemized" />
        <Stat label="Cash on hand" value={balance(pac.cashOnHand)} note={formatDay(pac.through)} />
      </section>

      <RecordLinks heading="Related nonprofit records" links={electionLinksForCommittee(pac.committeeId)} />

      {Math.abs(gap) > 1000 ? (
        <p className="rounded-lg border border-border bg-muted px-3 py-2 text-xs leading-5 text-muted-foreground">
          The committee&apos;s summary reports {formatMoney(pac.independentExpenditures ?? 0)} in independent
          expenditures, while itemized records add to {formatMoney(pac.itemizedIndependentExpenditures)}. The
          difference comes from reports filed after the bulk data was posted, or from spending not yet itemized.
        </p>
      ) : null}

      {fundedBy.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Money this committee gave to other tracked committees</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2 text-sm">
            {fundedBy.map((item) => (
              <Link key={item.committeeId} href={`/money/${item.committee}`} className="rounded-lg border border-border px-3 py-1.5">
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
            Grouped by source, including reported in-kind support. Transfers from other tracked committees are marked.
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
                      <Link className="font-medium text-primary hover:underline" href={"/money/" + item.fromEntity}>{entityName(item.fromEntity)}</Link>
                    ) : item.contributor === "Public First Action" ? (
                      <Link href="/nonprofits/public-first-action#election" className="font-medium text-primary hover:underline">{item.contributor}</Link>
                    ) : <span className="font-medium">{item.contributor}</span>}
                    <span className="block text-xs text-muted-foreground">
                      {item.kind === "tracked-committee" ? "Transfer from a tracked committee" : item.kind === "individual" ? employerName(item.employer) ?? "Individual" : "Organization"}
                    </span>
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground sm:table-cell">{formatDay(item.last)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    <SourceLink href={item.sourceUrl}>{electionMoney(item.amount)}</SourceLink>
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
        </CardHeader>
        <CardContent>
          {spending.length === 0 ? (
            <p className="text-sm text-muted-foreground">This committee reported no independent expenditures.</p>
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

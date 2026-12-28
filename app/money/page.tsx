import { Suspense } from "react";
import { notFound } from "next/navigation";
import { LoadingState } from "@/components/loading-state";
import { CycleLinks, EarlyReports } from "./filing-status";
import { electionCycle, electionMoney } from "@/lib/nonprofit-election";
import { ReceiptSources } from "@/components/receipt-sources";
import { ExactValue } from "@/components/exact-value";
import Link from "next/link";
import { FeaturedCompanies, moneyHref } from "./featured-companies";
import { CompanyIdentity } from "@/components/company-logo";
import { CompanyPin } from "@/components/company-priority";
import { MoneyExplorer } from "@/components/money-explorer";
import { PageHeading, SourceLink } from "@/components/ui-bits";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDay, legislators } from "@/lib/congress";
import { priorityCompanySlugs } from "@/lib/company-priority";
import { companySlugForEntity } from "@/lib/evidence";
import { campaignData, cycleLabel, cycleQuery, employerName, entityName, executiveGiftGroups, fec as currentCycle, networkTotals, pacCandidateTotals, seatLabel, transactionDates } from "@/lib/fec";
import { formatCompactMoney, formatMoney, formatRankedMoney } from "@/lib/format";

function Amount({ value }: { value?: number | null }) {
  return value == null ? "—" : <span title={electionMoney(value)}>{formatRankedMoney(value)}</span>;
}

export const metadata = {
  title: "Campaign money · Lobbied",
  description: "AI super PAC spending, donors, PAC contributions and executive contributions, each kept separate.",
};

const memberByFec = new Map(legislators.flatMap((person) => person.fec.map((id) => [id, person] as const)));

type Props = { searchParams: Promise<{ cycle?: string | string[] }> };

export default function MoneyPage(props: Props) {
  return <Suspense fallback={<LoadingState label="Loading campaign records…" />}><MoneyContent {...props} /></Suspense>;
}

async function MoneyContent({ searchParams }: Props) {
  const fec = campaignData((await searchParams).cycle);
  if (!fec) notFound();
  const totals = networkTotals(fec);
  const query = cycleQuery(fec.cycle);
  const label = cycleLabel(fec.cycle);
  const through = [...new Set(fec.superPacs.map(pac => pac.through))];
  const dates = Object.values(fec.bulkDates).sort();
  const inputs = transactionDates(fec);
  const races = fec.independentExpenditures.map((row) => {
    const person = row.candidateId ? memberByFec.get(row.candidateId) : undefined;
    return {
      candidateId: row.candidateId,
      name: person?.name ?? row.candidate,
      member: person ? { slug: person.slug, id: person.id } : undefined,
      seat: seatLabel(row),
      party: row.party || person?.party || "",
      committee: row.committee,
      committeeName: entityName(row.committee),
      amount: row.amount,
      side: row.side,
      sourceUrl: row.sourceUrl,
    };
  });
  const receipts = fec.superPacReceipts.filter((r) => r.amount >= 100_000).slice(0, 30);
  const orgGifts = fec.orgGifts.filter((g) => g.amount >= 25_000).slice(0, 25);
  const execTotals = executiveGiftGroups(fec)
    .map(({ gifts, ...person }) => {
      return { ...person, total: gifts.reduce((s, g) => s + g.amount, 0), gifts: gifts.length, top: gifts[0] };
    })
    .filter((p) => p.total > 0)
    .sort((a, b) => b.total - a.total);
  const employees = Object.entries(fec.employeeGifts)
    .map(([slug, item]) => ({ slug, ...item }))
    .sort((a, b) => b.amount - a.amount)
    .filter((item, index) => index < 15 || priorityCompanySlugs.includes(item.slug));
  const pacTotals = [...pacCandidateTotals(fec)].sort((a, b) => b[1] - a[1]);

  return (
    <main className="page-shell gap-6">
      <div className="flex flex-wrap items-end justify-between gap-x-5 gap-y-1">
        <PageHeading eyebrow={`FEC · ${label} cycle`} title="Campaign money" />
        <Link href="/money/bill-sponsors" className="home-link inline-flex min-h-11 items-center">
          PAC gifts to AI bill sponsors{fec.cycle !== currentCycle.cycle && " · " + cycleLabel(currentCycle.cycle)} →
        </Link>
      </div>
      <CycleLinks cycle={fec.cycle} path="/money" />
      <p className="-mt-4 text-xs leading-5 text-muted-foreground">
        FEC file dates · PAC checks {formatDay(inputs.pac)} · Individual gifts {formatDay(inputs.individual)}
        {" "}· Committee summaries {formatDay(inputs.summaries)} · Rapid notices {formatDay(inputs.notices)}
      </p>
      <FeaturedCompanies data={fec} pacTotals={new Map(pacTotals)} />

      <div className="space-y-3">
        <h2 className="font-heading text-xl font-bold">Independent spending</h2>
        <p className="text-sm leading-6 text-muted-foreground">
          AI super PACs spend money to support or oppose candidates. Campaigns don’t receive these payments.{" "}
          Regular Schedule E filings match committee totals to the cent
          {through.length === 1 ? ` through ${formatDay(through[0])}.` : " through each date listed below."}{" "}
          <Link href="/network#funding" className="home-link whitespace-nowrap">Follow the money →</Link>
        </p>
        <MoneyExplorer key={fec.cycle} rows={races} cycleQuery={query} />
        <EarlyReports rows={fec.provisionalExpenditures} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Super PACs · {label} cycle</CardTitle>
          <CardDescription>
            In regular filings checked against the {formatDay(inputs.receipts)} FEC summaries, the {fec.superPacs.length} committees reported{" "}
            <ExactValue detail={electionMoney(totals.outsideReceipts)}>{formatCompactMoney(totals.outsideReceipts)}</ExactValue>
            {" "}in itemized contributions from outside this group. This excludes{" "}
            <ExactValue detail={electionMoney(totals.transfers)}>{formatCompactMoney(totals.transfers)}</ExactValue>
            {" "}in transfers between them. The committee totals below also include transfers, refunds, interest and unitemized receipts.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Committee</TableHead>
                <TableHead className="text-right">Raised</TableHead>
                <TableHead className="text-right whitespace-normal">Spent on races</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Through</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {fec.superPacs.map((pac) => (
                <TableRow key={pac.committeeId}>
                  <TableCell className="wrap-anywhere whitespace-normal max-sm:px-1 max-sm:text-[13px]">
                    <Link href={`/money/${pac.slug}${query}`} className="inline-flex min-h-7 items-center font-medium text-primary underline-offset-2 hover:underline">
                      {pac.name}
                    </Link>
                    <span className="block text-xs text-muted-foreground [&_a]:inline-flex [&_a]:min-h-7 [&_a]:items-center">
                      <SourceLink href={pac.url}>FEC {pac.committeeId}</SourceLink>
                      <span className="block sm:hidden">Through {formatDay(pac.through)}</span>
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums max-sm:px-1 max-sm:text-xs"><Amount value={pac.receipts} /></TableCell>
                  <TableCell className="text-right tabular-nums max-sm:px-1 max-sm:text-xs"><Amount value={pac.independentExpenditures} /></TableCell>
                  <TableCell className="hidden text-right text-muted-foreground sm:table-cell">{formatDay(pac.through)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">
            The committees reported {electionMoney(totals.reported)} in independent spending.
            The chart counts each item once, after applying amendments and excluding memo entries.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Largest itemized receipts by source</CardTitle>
          <CardDescription>Up to 30 sources of $100,000 or more, including in-kind support and transfers. Open an amount for the FEC record.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Received from</TableHead>
                <TableHead className="hidden sm:table-cell">Committee</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {receipts.map((item) => (
                <TableRow key={`${item.committeeId}-${item.contributor}`}>
                  <TableCell className="wrap-anywhere whitespace-normal max-sm:px-1 max-sm:text-[13px]">
                    {item.fromEntity && item.kind === "tracked-committee" ? (
                      <Link className="font-medium text-primary hover:underline" href={"/money/" + item.fromEntity + query}>{entityName(item.fromEntity)}</Link>
                    ) : fec.cycle === electionCycle && item.contributor === "Public First Action" ? (
                      <Link href="/nonprofits/public-first-action#election" className="font-medium text-primary hover:underline">{item.contributor}</Link>
                    ) : <span className="font-medium">{item.contributor}</span>}
                    <span className="block text-xs text-muted-foreground">
                      {item.kind === "individual" ? employerName(item.employer) ?? "Individual" : item.kind === "tracked-committee" ? "Transfer from a tracked committee" : "Organization"}
                      <span className="sm:hidden"> · {entityName(item.committee)}</span>
                    </span>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell"><Link href={"/money/" + item.committee + query} className="text-primary hover:underline">{entityName(item.committee)}</Link></TableCell>
                  <TableCell className="text-right tabular-nums max-sm:px-1 max-sm:text-xs">
                    <ReceiptSources receipt={item}><Amount value={item.amount} /></ReceiptSources>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <section className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>PAC contributions to candidates</CardTitle>
            <CardDescription>
              Net itemized contributions to House and Senate candidates from affiliated PACs include negative adjustments. Independent spending is separate.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">
              {pacTotals.map(([slug, amount]) => (
                <li key={slug} className="flex items-center justify-between gap-3 py-2">
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <CompanyIdentity slug={slug} name={entityName(slug)} href={moneyHref(slug)} />
                    <CompanyPin slug={slug} />
                  </span>
                  <span className="font-medium tabular-nums"><Amount value={amount} /></span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Executives&apos; own gifts</CardTitle>
            <CardDescription>
              We match the executive’s name and reported employer. We exclude gifts from spouses and records
              where we could not verify the employer.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">
              {execTotals.map((person) => (
                <li key={person.slug + "/" + person.org} className="py-2">
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      {person.name} <CompanyPin slug={person.org} />
                    </span>
                    <span className="font-medium tabular-nums"><Amount value={person.total} /></span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {companySlugForEntity(person.org)
                      ? <Link className="text-primary hover:underline" href={moneyHref(person.org)}>{entityName(person.org)}</Link>
                      : entityName(person.org)} · {person.gifts} {person.gifts === 1 ? "gift" : "gifts"}
                    {person.top ? ` · largest ${formatMoney(person.top.amount)} to ${person.top.committeeName}` : ""}
                    {person.note ? ` · ${person.note}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Contributions from organizations</CardTitle>
          <CardDescription>
            Up to 25 gifts of at least $25,000 reported on Schedule A. We exclude PACs, transfers, advertising
            revenue and receipts whose donor or purpose we could not confirm.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {orgGifts.length === 0 ? (
            <p className="text-sm text-muted-foreground">No verified gifts meet this threshold.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Organization</TableHead>
                  <TableHead>Recipient</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orgGifts.map((gift) => (
                  <TableRow key={gift.file + "-" + gift.transactionId}>
                    <TableCell className="wrap-anywhere whitespace-normal max-sm:px-1 max-sm:text-[13px]">
                      <span className="font-medium">{entityName(gift.entity)} <CompanyPin slug={gift.entity} /></span>
                      <span className="block text-xs text-muted-foreground">{gift.contributor} · {formatDay(gift.date)}</span>
                    </TableCell>
                    <TableCell className="wrap-anywhere whitespace-normal max-sm:px-1 max-sm:text-[13px]">{gift.committeeName}
                      <span className="block text-xs text-muted-foreground">Line {gift.line.slice(2)}
                        {gift.purpose && ` · ${gift.purpose}`}</span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums max-sm:px-1 max-sm:text-xs">
                      <SourceLink href={gift.sourceUrl}>{electionMoney(gift.amount)}</SourceLink>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Gifts by people who list these employers</CardTitle>
          <CardDescription>
            Individuals report their own employer. Some gifts also appear under executives’ names above. Count those gifts only once.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Employer</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="hidden text-right sm:table-cell">To candidates</TableHead>
                <TableHead className="hidden text-right sm:table-cell">To super PACs</TableHead>
                <TableHead className="hidden text-right md:table-cell">By named executives</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {employees.map((item) => (
                <TableRow key={item.slug}>
                  <TableCell className="wrap-anywhere whitespace-normal max-sm:px-1 max-sm:text-[13px]">
                    <span className="inline-flex max-w-full items-center gap-1.5">
                      <CompanyIdentity slug={item.slug} name={entityName(item.slug)} href={moneyHref(item.slug)} />
                      <CompanyPin slug={item.slug} />
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums max-sm:px-1 max-sm:text-xs"><Amount value={item.amount} /></TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell"><Amount value={item.toCandidates} /></TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell"><Amount value={item.toSuperPacs} /></TableCell>
                  <TableCell className="hidden text-right tabular-nums md:table-cell"><Amount value={item.namedExecutives ?? 0} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <details className="text-xs leading-6 text-muted-foreground">
        <summary className="cursor-pointer">FEC source files · {formatDay(dates[0])} – {formatDay(dates.at(-1))}</summary>
        <p><SourceLink href={fec.source}>FEC bulk data</SourceLink> · {label} cycle. The dates below show when the FEC updated each file.</p>
        <ul>
          {Object.entries(fec.bulkDates).map(([file, day]) => <li key={file}>{file} · {formatDay(day)}</li>)}
        </ul>
        <p>Schedule A receipts of $5,000 or more screened for organization contributions</p>
        <ul>
          {Object.entries(fec.receiptClassifications).map(([kind, count]) => <li key={kind}>{kind} · {count}</li>)}
        </ul>
      </details>
    </main>
  );
}

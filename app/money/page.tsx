import Link from "next/link";
import { CompanyIdentity } from "@/components/company-logo";
import { PartyMark } from "@/components/party-mark";
import { PageHeading, Pill, SourceLink, Stat } from "@/components/ui-bits";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDay, legislators } from "@/lib/congress";
import { entityName, executives, fec, networkTotals, seatLabel } from "@/lib/fec";
import { formatCompactMoney, formatMoney } from "@/lib/format";

export const metadata = {
  title: "Campaign money · Lobbied",
  description: "AI super PAC spending, donors, corporate PAC gifts and executive contributions, each kept separate.",
};

const memberByFec = new Map(legislators.flatMap((person) => person.fec.map((id) => [id, person] as const)));

export default function MoneyPage() {
  const totals = networkTotals();
  const races = fec.independentExpenditures.slice(0, 30);
  const receipts = fec.superPacReceipts.filter((r) => r.amount >= 100_000).slice(0, 30);
  const orgGifts = fec.orgGifts.filter((g) => g.amount >= 25_000).slice(0, 25);
  const execTotals = executives
    .map((person) => {
      const gifts = fec.executiveGifts.filter((g) => g.person === person.slug);
      return { ...person, total: gifts.reduce((s, g) => s + g.amount, 0), gifts: gifts.length, top: gifts[0] };
    })
    .filter((p) => p.total > 0)
    .sort((a, b) => b.total - a.total);
  const employees = Object.entries(fec.employeeGifts)
    .map(([slug, item]) => ({ slug, ...item }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 15);
  const pacTotals = Object.entries(
    fec.companyPacGifts.reduce<Record<string, number>>((acc, gift) => {
      acc[gift.entity] = (acc[gift.entity] ?? 0) + gift.amount;
      return acc;
    }, {}),
  ).sort((a, b) => b[1] - a[1]);

  return (
    <main className="page-shell gap-6">
      <PageHeading eyebrow={`Federal Election Commission · 2025–2026 cycle · bulk data of ${formatDay(fec.retrievedAt)}`} title="Campaign money">
        Lobbying money and campaign money are different things and are never added together here. This page keeps
        five kinds of campaign money apart: super PAC spending for or against candidates, super PAC donors,
        corporate PAC gifts, gifts made by companies in their own name, and gifts by executives and employees.
        A gift shows support. It does not show that anything was asked for or given in return.
      </PageHeading>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Super PAC spending for candidates" value={formatCompactMoney(totals.support)} note="Itemized independent expenditures" />
        <Stat label="Super PAC spending against candidates" value={formatCompactMoney(totals.oppose)} note="Itemized independent expenditures" />
        <Stat label="Super PACs tracked" value={fec.superPacs.length} note="Committees funded by AI investors and companies" />
        <Stat label="Money raised from outside the network" value={formatCompactMoney(totals.outsideReceipts)} note="Transfers between these committees excluded" />
      </section>

      <Card>
        <CardHeader>
          <CardTitle>The super PACs</CardTitle>
          <CardDescription>
            Raised and spent totals come from each committee&apos;s FEC summary through the date shown. Leading the
            Future reports no independent expenditures of its own; it funds Think Big and American Mission, and
            Public First funds Jobs and Democracy PAC and Defending Our Values PAC.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Committee</TableHead>
                <TableHead className="text-right">Raised</TableHead>
                <TableHead className="text-right">Spent for or against candidates</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Through</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {fec.superPacs.map((pac) => (
                <TableRow key={pac.committeeId}>
                  <TableCell className="whitespace-normal">
                    <Link href={`/money/${pac.slug}`} className="font-medium underline-offset-2 hover:underline">
                      {pac.name}
                    </Link>
                    <span className="block text-xs text-muted-foreground">
                      <SourceLink href={pac.url}>FEC {pac.committeeId}</SourceLink>
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney(pac.receipts ?? null)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney(pac.independentExpenditures ?? null)}</TableCell>
                  <TableCell className="hidden text-right text-muted-foreground sm:table-cell">{formatDay(pac.through)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Where the super PACs spent</CardTitle>
          <CardDescription>
            Independent expenditures are spending for or against a candidate that the campaign does not coordinate.
            Totals drop filings that were later replaced by an amendment.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Candidate</TableHead>
                <TableHead className="hidden sm:table-cell">Committee</TableHead>
                <TableHead>Side</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {races.map((item) => {
                const member = item.candidateId ? memberByFec.get(item.candidateId) : undefined;
                return (
                  <TableRow key={`${item.committeeId}-${item.candidateId}-${item.side}-${item.candidate}`}>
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
                      <span className="block text-xs text-muted-foreground">
                        {seatLabel(item)} · {item.party.slice(0, 3)}
                        <span className="sm:hidden"> · {entityName(item.committee)}</span>
                      </span>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <Link href={`/money/${item.committee}`} className="underline-offset-2 hover:underline">
                        {entityName(item.committee)}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Pill tone={item.side === "support" ? "good" : "bad"}>{item.side === "support" ? "For" : "Against"}</Pill>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <SourceLink href={item.sourceUrl}>{formatMoney(item.amount)}</SourceLink>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Who funds the super PACs</CardTitle>
          <CardDescription>Itemized receipts of $100,000 or more. Each links to the filing that reported it.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Donor</TableHead>
                <TableHead className="hidden sm:table-cell">Committee</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {receipts.map((item) => (
                <TableRow key={`${item.committeeId}-${item.contributor}`}>
                  <TableCell className="whitespace-normal">
                    <span className="font-medium">{item.contributor}</span>
                    <span className="block text-xs text-muted-foreground">
                      {item.kind === "individual" ? item.employer ?? "Individual" : item.kind === "tracked-committee" ? "Transfer from a tracked committee" : "Organization"}
                      <span className="sm:hidden"> · {entityName(item.committee)}</span>
                    </span>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">{entityName(item.committee)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    <SourceLink href={item.sourceUrl}>{formatMoney(item.amount)}</SourceLink>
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
            <CardTitle>Corporate PAC gifts to candidates</CardTitle>
            <CardDescription>
              A corporate PAC raises money from eligible employees and gives it to candidates, within legal limits.
              These are not company treasury funds.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">
              {pacTotals.map(([slug, amount]) => (
                <li key={slug} className="flex items-center justify-between gap-3 py-2">
                  <CompanyIdentity slug={slug} name={entityName(slug)} href={`/companies/${slug}`} />
                  <span className="font-medium tabular-nums">{formatMoney(amount)}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Executives&apos; own gifts</CardTitle>
            <CardDescription>
              Contributions reported under the executive&apos;s name, matched by name and reported employer. Gifts by a
              spouse are included only where noted on the person&apos;s record.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">
              {execTotals.map((person) => (
                <li key={person.slug} className="py-2">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-medium">{person.name}</span>
                    <span className="font-medium tabular-nums">{formatMoney(person.total)}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {entityName(person.org)} · {person.gifts} gifts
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
          <CardTitle>Gifts made in a company&apos;s own name</CardTitle>
          <CardDescription>
            Companies cannot give to federal candidates. They can give to super PACs and some other committees.
            Gifts of $25,000 or more by tracked organizations, excluding their PACs.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {orgGifts.length === 0 ? (
            <p className="text-sm text-muted-foreground">No such gifts of $25,000 or more appear in the bulk data.</p>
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
                {orgGifts.map((gift, index) => (
                  <TableRow key={index}>
                    <TableCell className="whitespace-normal">
                      <span className="font-medium">{entityName(gift.entity)}</span>
                      <span className="block text-xs text-muted-foreground">{formatDay(gift.date)}</span>
                    </TableCell>
                    <TableCell className="whitespace-normal">{gift.committeeName}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      <SourceLink href={gift.sourceUrl}>{formatMoney(gift.amount)}</SourceLink>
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
            Totals of itemized contributions from individuals whose FEC record names the organization as employer.
            The employer field is self-reported, and an employee&apos;s gift is the employee&apos;s choice. Totals include
            the executives named above.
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
                  <TableCell className="whitespace-normal">
                    <CompanyIdentity slug={item.slug} name={entityName(item.slug)} href={`/companies/${item.slug}`} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney(item.amount)}</TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">{formatMoney(item.toCandidates)}</TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">{formatMoney(item.toSuperPacs)}</TableCell>
                  <TableCell className="hidden text-right tabular-nums md:table-cell">{formatMoney(item.namedExecutives ?? 0)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Source: <SourceLink href={fec.source}>FEC bulk data</SourceLink>, 2025–2026 cycle. Gifts to tax-exempt advocacy
        groups that are not political committees, such as 501(c)(4) organizations, are not reported to the FEC and are
        not counted here.
      </p>
    </main>
  );
}

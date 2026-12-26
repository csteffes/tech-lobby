import Link from "next/link";
import { CompanyIdentity } from "@/components/company-logo";
import { PartyMark } from "@/components/party-mark";
import { PageHeading, SourceLink, Stat } from "@/components/ui-bits";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDay, legislators } from "@/lib/congress";
import { companySlugForEntity } from "@/lib/evidence";
import { entityName, executives, fec, networkTotals, seatLabel } from "@/lib/fec";
import { formatCompactMoney, formatMoney, formatRankedMoney } from "@/lib/format";

function Amount({ value }: { value?: number | null }) {
  return value == null ? "—" : <span title={formatMoney(value)}>{formatRankedMoney(value)}</span>;
}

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
        Follow super PAC spending and see who funds campaigns. Personal contributions, corporate gifts and PAC
        transfers are separate from lobbying expenses. These records alone can’t explain a vote.{" "}
        <Link href="/nonprofits" className="text-primary">Explore nonprofit funding</Link>.
      </PageHeading>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Super PAC spending for candidates" value={formatCompactMoney(totals.support)} note="Itemized independent expenditures" />
        <Stat label="Super PAC spending against candidates" value={formatCompactMoney(totals.oppose)} note="Itemized independent expenditures" />
        <Stat label="Super PACs tracked" value={fec.superPacs.length} note="Committees funded by AI investors and companies" />
        <Stat label="Money raised from outside the network" value={formatCompactMoney(totals.outsideReceipts)} note="Transfers between these committees excluded" />
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Super PACs</CardTitle>
          <CardDescription>
            Committee summaries show funds raised and independent spending for or against candidates.
            Transfers between these PACs are excluded from the outside funding total.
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
                    <Link href={`/money/${pac.slug}`} className="font-medium underline-offset-2 hover:underline">
                      {pac.name}
                    </Link>
                    <span className="block text-xs text-muted-foreground">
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
                    <TableCell className="wrap-anywhere whitespace-normal max-sm:px-1 max-sm:text-[13px]">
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
                      <span className="text-xs">{item.side === "support" ? "For" : "Against"}</span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums max-sm:px-1 max-sm:text-xs">
                      <SourceLink href={item.sourceUrl}><Amount value={item.amount} /></SourceLink>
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
          <CardDescription>Itemized receipts of $100,000 or more by source, including reported in-kind support. Each amount links to FEC records.</CardDescription>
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
                    {item.contributor === "Public First Action" ? (
                      <Link href="/nonprofits/public-first-action#election" className="font-medium text-primary hover:underline">{item.contributor}</Link>
                    ) : <span className="font-medium">{item.contributor}</span>}
                    <span className="block text-xs text-muted-foreground">
                      {item.kind === "individual" ? item.employer ?? "Individual" : item.kind === "tracked-committee" ? "Transfer from a tracked committee" : "Organization"}
                      <span className="sm:hidden"> · {entityName(item.committee)}</span>
                    </span>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">{entityName(item.committee)}</TableCell>
                  <TableCell className="text-right tabular-nums max-sm:px-1 max-sm:text-xs">
                    <SourceLink href={item.sourceUrl}><Amount value={item.amount} /></SourceLink>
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
              These gifts come from corporate PACs funded by eligible contributors, separately from the companies’ own funds.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">
              {pacTotals.map(([slug, amount]) => (
                <li key={slug} className="flex items-center justify-between gap-3 py-2">
                  <CompanyIdentity slug={slug} name={entityName(slug)} href={`/companies/${companySlugForEntity(slug) ?? slug}`} />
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
                    <span className="font-medium tabular-nums"><Amount value={person.total} /></span>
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
            Gifts of at least $25,000 to committees from tracked organizations, excluding their PACs.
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
                    <TableCell className="wrap-anywhere whitespace-normal max-sm:px-1 max-sm:text-[13px]">
                      <span className="font-medium">{entityName(gift.entity)}</span>
                      <span className="block text-xs text-muted-foreground">{formatDay(gift.date)}</span>
                    </TableCell>
                    <TableCell className="wrap-anywhere whitespace-normal max-sm:px-1 max-sm:text-[13px]">{gift.committeeName}</TableCell>
                    <TableCell className="text-right tabular-nums max-sm:px-1 max-sm:text-xs">
                      <SourceLink href={gift.sourceUrl}><Amount value={gift.amount} /></SourceLink>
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
            Individuals report their own employer. These totals include the executives above and reflect personal choices.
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
                    <CompanyIdentity slug={item.slug} name={entityName(item.slug)} href={`/companies/${companySlugForEntity(item.slug) ?? item.slug}`} />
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

      <p className="text-xs text-muted-foreground">
        <SourceLink href={fec.source}>FEC bulk data</SourceLink> · 2025–2026 cycle. These records cover campaign money.
        They exclude charitable giving.
      </p>
    </main>
  );
}

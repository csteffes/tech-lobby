import Link from "next/link";
import { PartyLegend, PartyMark } from "@/components/party-mark";
import { PageHeading, Stat } from "@/components/ui-bits";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { bills, legislators, seatLabel, votes } from "@/lib/congress";
import { fec } from "@/lib/fec";
import { formatMoney } from "@/lib/format";

export const metadata = {
  title: "Members of Congress · Lobbied",
  description: "Members of Congress on AI bills: sponsorship, votes, and super PAC spending in their races.",
};

export default function PeoplePage() {
  const current = legislators.filter((p) => p.current);
  const sponsors = new Map<string, number>();
  for (const bill of bills) {
    if (bill.sponsor && !bill.vehicle) sponsors.set(bill.sponsor, (sponsors.get(bill.sponsor) ?? 0) + 1);
  }
  const topSponsors = current
    .filter((p) => sponsors.get(p.id))
    .sort((a, b) => (sponsors.get(b.id) ?? 0) - (sponsors.get(a.id) ?? 0))
    .slice(0, 20);

  const memberByFec = new Map(current.flatMap((p) => p.fec.map((id) => [id, p] as const)));
  const spending = new Map<string, { support: number; oppose: number }>();
  for (const item of fec.independentExpenditures) {
    const member = item.candidateId ? memberByFec.get(item.candidateId) : undefined;
    if (!member) continue;
    const entry = spending.get(member.id) ?? { support: 0, oppose: 0 };
    entry[item.side] += item.amount;
    spending.set(member.id, entry);
  }
  const targeted = current
    .filter((p) => spending.has(p.id))
    .sort((a, b) => {
      const x = spending.get(a.id)!;
      const y = spending.get(b.id)!;
      return y.support + y.oppose - (x.support + x.oppose);
    });

  return (
    <main className="page-shell gap-6">
      <PageHeading eyebrow="119th Congress" title="Members of Congress">
        Each profile shows the AI bills a member sponsored or cosponsored, how they voted on AI measures, and
        money spent for or against them by AI-funded super PACs. Placing these side by side does not show that
        one caused another.
      </PageHeading>
      <PartyLegend />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Members in office" value={current.length} note="House and Senate" />
        <Stat label="Sponsored an AI bill" value={sponsors.size} note="Standalone AI bills" />
        <Stat label="Recorded AI votes" value={votes.length} note="Roll calls on AI bills and amendments" />
        <Stat label="Members with super PAC spending" value={targeted.length} note="Sitting members only" />
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Most AI bills sponsored</CardTitle>
            <CardDescription>Lead sponsor of standalone AI bills in this Congress.</CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="divide-y divide-border text-sm">
              {topSponsors.map((person) => (
                <li key={person.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      <PartyMark party={person.party} />
                      <Link href={`/people/${person.slug}`} className="font-medium underline-offset-2 hover:underline">
                        {person.name}
                      </Link>
                    </span>
                    <span className="block pl-4 text-xs text-muted-foreground">{seatLabel(person)}</span>
                  </span>
                  <span className="font-medium tabular-nums">{sponsors.get(person.id)}</span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Sitting members and AI super PAC spending</CardTitle>
            <CardDescription>Independent expenditures in the 2026 cycle, for or against the member.</CardDescription>
          </CardHeader>
          <CardContent>
            {targeted.length === 0 ? (
              <p className="text-sm text-muted-foreground">No itemized spending names a sitting member.</p>
            ) : (
              <ul className="divide-y divide-border text-sm">
                {targeted.map((person) => {
                  const item = spending.get(person.id)!;
                  return (
                    <li key={person.id} className="flex items-center justify-between gap-3 py-2">
                      <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <PartyMark party={person.party} />
                          <Link href={`/people/${person.slug}`} className="font-medium underline-offset-2 hover:underline">
                            {person.name}
                          </Link>
                        </span>
                        <span className="block pl-4 text-xs text-muted-foreground">{seatLabel(person)}</span>
                      </span>
                      <span className="text-right text-xs tabular-nums">
                        {item.support > 0 ? <span className="block text-positive">{formatMoney(item.support)} for</span> : null}
                        {item.oppose > 0 ? <span className="block text-negative">{formatMoney(item.oppose)} against</span> : null}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>All members</CardTitle>
          <CardDescription>Members who left Congress since January 2025 also have profiles, linked from the bills they sponsored.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {[...current]
              .sort((a, b) => a.last.localeCompare(b.last))
              .map((person) => (
                <li key={person.id} className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <PartyMark party={person.party} />
                    <Link href={`/people/${person.slug}`} className="truncate underline-offset-2 hover:underline">
                      {person.name}
                    </Link>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{seatLabel(person).split(",")[0]}</span>
                </li>
              ))}
          </ul>
        </CardContent>
      </Card>
    </main>
  );
}

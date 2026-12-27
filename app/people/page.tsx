import { Suspense } from "react";
import { PageHeading } from "@/components/ui-bits";
import { CampaignTies, type CampaignQuery } from "./campaign-ties";
import { PeopleExplorer } from "@/components/people-explorer";
import { bills, congressLabel, rosterRetrievedAt, formatDay, legislators, seatLabel, votes } from "@/lib/congress";
import { sponsorshipCounts } from "@/lib/dashboard";
import { fec } from "@/lib/fec";

export const metadata = {
  title: "Members of Congress · Lobbied",
  description: "Explore AI bills, votes and campaign contributions linked to tech companies for sitting members of Congress.",
};

export default function PeoplePage({ searchParams }: { searchParams: Promise<CampaignQuery> }) {
  const current = legislators.filter((p) => p.current);
  const { sponsored, participants } = sponsorshipCounts(bills);
  const memberByFec = new Map(current.flatMap((p) => p.fec.map((id) => [id, p] as const)));
  const spending = new Map<string, { support: number; oppose: number }>();
  for (const item of fec.independentExpenditures) {
    const member = item.candidateId ? memberByFec.get(item.candidateId) : undefined;
    if (!member) continue;
    const entry = spending.get(member.id) ?? { support: 0, oppose: 0 };
    entry[item.side] += item.amount;
    spending.set(member.id, entry);
  }

  return (
    <main className="page-shell gap-6">
      <PageHeading eyebrow={`${congressLabel} · roster checked ${formatDay(rosterRetrievedAt)}`} title="Members of Congress">
        Explore campaign funding and see who sponsored or cosponsored standalone AI bills.
      </PageHeading>
      <Suspense fallback={<div className="h-20 border-y py-5 text-sm text-muted-foreground">Loading campaign ties…</div>}>
        <CampaignTies searchParams={searchParams} />
      </Suspense>
      <PeopleExplorer cycle={fec.cycle} people={current.sort((a, b) => a.last.localeCompare(b.last)).map((person) => ({
        id: person.id,
        slug: person.slug,
        name: person.name,
        party: person.party,
        state: person.state,
        chamber: person.chamber,
        seat: seatLabel(person),
        committees: person.committees.map((item) => item.name),
        sponsored: sponsored.get(person.id) ?? 0,
        participates: participants.has(person.id),
        spending: spending.get(person.id),
      }))} />
      <p className="text-xs text-muted-foreground">
        The House includes delegates and the resident commissioner. Member profiles include votes from {votes.length} tracked roll calls on AI bills and amendments.{" "}
        <a className="underline" href="https://www.govinfo.gov/bulkdata/BILLSTATUS">GovInfo bill records</a>
      </p>
    </main>
  );
}

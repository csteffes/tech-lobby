import { PageHeading } from "@/components/ui-bits";
import { formatDay, partyLetter } from "@/lib/congress";
import { homePac } from "@/lib/home-pac";
import { periodLabel, snapshot } from "@/lib/snapshot";
import { HomePacList } from "./home-pac-list";

export function displayPair({ sponsorState, ...pair }: ReturnType<typeof homePac>["pairs"][number], featured: boolean) {
  return {
    ...pair, featured, pacLast: formatDay(pair.pacLast),
    seat: [partyLetter(pair.sponsorParty), sponsorState].filter(Boolean).join("-"),
  };
}

export type PacPair = ReturnType<typeof displayPair>;

export function HomePac() {
  const { examples, pairs, sponsorCount, billCount, cycle, retrievedAt } = homePac();
  return (
    <>
      <PageHeading title="PAC gifts to AI bill sponsors"
        eyebrow={`Lobbying through ${periodLabel(snapshot.latestPeriodId)} · ${cycle} cycle · FEC data retrieved ${formatDay(retrievedAt)}`}>
        {pairs.length ? (
          <p>
            We matched lobbying reports on <strong className="text-foreground">{billCount} bills</strong> to contributions received by <strong className="text-foreground">{sponsorCount} sponsors</strong>.
            In each case, a tech company’s filings named the bill and its PAC gave to the sponsor’s campaign.
            Gifts can predate a bill or follow enactment. These records don’t establish influence over a vote.
          </p>
        ) : <p>No matching contributions and lobbying reports for this cycle.</p>}
      </PageHeading>
      {pairs.length > 0 && <HomePacList pairs={pairs.map(pair => displayPair(pair, examples.includes(pair)))} cycle={cycle} />}
    </>
  );
}

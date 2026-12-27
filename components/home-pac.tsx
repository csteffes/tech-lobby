import Link from "next/link";
import { formatDay, partyLetter } from "@/lib/congress";
import { homePac } from "@/lib/home-pac";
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
  if (!examples.length) return null;
  return (
    <section id="campaigns" aria-labelledby="campaign-heading" className="mt-8 border-y bg-[#f6f9ff] px-4 py-5 sm:px-6 sm:py-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h2 id="campaign-heading" className="home-heading">Lobbying and campaign money</h2>
        <Link className="home-link" href="/money">Campaign money →</Link>
      </div>
      <p className="mt-2 max-w-4xl text-sm leading-relaxed text-muted-foreground">
        For each of these <strong className="text-foreground">{billCount} AI bills</strong>, a tech company named the bill in a lobbying report and its affiliated PAC gave to the sponsor’s campaign. The records cover <strong className="text-foreground">{sponsorCount} sponsors</strong> and don’t show whether a donation influenced a vote.
      </p>
      <HomePacList pairs={pairs.map(pair => displayPair(pair, examples.includes(pair)))} cycle={cycle} />
      <p className="mt-3 text-xs leading-5 text-muted-foreground">
        Examples favor the most quarters of lobbying, then the most reports, with a different company and sponsor each time.
        {" "}Totals use {cycle} election cycle records available from the FEC on {formatDay(retrievedAt)}. Gifts can predate a bill or follow enactment.
      </p>
    </section>
  );
}

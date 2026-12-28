import type { Metadata } from "next";
import Link from "next/link";
import { HomeBills } from "@/components/home-bills";
import { HomeOverview } from "@/components/home-overview";
import { HomeRanking, SpendingLead } from "@/components/home-ranking";
import { InsideFilings } from "@/components/inside-filings";
import { homeQuarter, homeRanking } from "@/lib/home-brief";
import { siteShareMetadata } from "@/lib/site-preview";

const headline = "Who’s lobbying Congress on AI?";

export const metadata: Metadata = {
  title: headline + " · Lobbied",
  description: "Compare reported lobbying spending, follow new AI bills and see which companies name them in federal disclosures.",
  ...siteShareMetadata("/"),
};

export default function HomePage() {
  const ranking = homeRanking();
  const quarter = homeQuarter();
  return (
    <main className="page-shell pt-5 pb-0 sm:pt-8">
      <HomeOverview headline={headline} heatmap={quarter.heatmap}
        quarterLead={<SpendingLead ranking={quarter} />}
        annualLead={<SpendingLead ranking={ranking} />}
        annualRanking={ranking.periods.length === 4 ? <HomeRanking ranking={ranking} /> : null}
        bills={<HomeBills />} />
      <InsideFilings />
      <nav aria-label="More research" className="flex flex-wrap items-center gap-x-5 border-t pt-2 text-[13px] font-medium text-muted-foreground [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:hover:text-primary [&_a]:hover:underline">
        <Link href="/research/insights">More insights</Link>
        <Link href="/research/lobbying-map">The Lobbying Network</Link>
        <Link id="campaigns" href="/money/bill-sponsors">Sponsor contributions</Link>
        <Link id="weekly-heading" href="/feed">Activity feed</Link>
        <Link className="min-[760px]:ml-auto" href="/method">Sources and methodology →</Link>
      </nav>
    </main>
  );
}

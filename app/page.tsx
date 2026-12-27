import type { Metadata } from "next";
import Link from "next/link";
import { HomeBills } from "@/components/home-bills";
import { HomeRanking, SpendingLead } from "@/components/home-ranking";
import { InsideFilings } from "@/components/inside-filings";
import { homeRanking } from "@/lib/home-brief";
import { siteShareMetadata } from "@/lib/site-preview";

const headline = "Who’s lobbying Congress on AI?";

export const metadata: Metadata = {
  title: headline + " · Lobbied",
  description: "Compare reported lobbying spending, follow new AI bills and see which companies name them in federal disclosures.",
  ...siteShareMetadata("/"),
};

export default function HomePage() {
  const ranking = homeRanking();
  return (
    <main className="page-shell pt-5 pb-0 sm:pt-8">
      <header className="border-b-[1.5px] border-foreground pb-4 sm:pb-6">
        <h1 className="font-heading text-[29px] leading-[1.08] font-extrabold sm:text-[clamp(34px,4.2vw,47px)]">{headline}</h1>
        <SpendingLead ranking={ranking} />
      </header>
      <div className="grid min-[760px]:grid-cols-2 min-[760px]:py-6">
        <HomeRanking ranking={ranking} />
        <HomeBills />
      </div>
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

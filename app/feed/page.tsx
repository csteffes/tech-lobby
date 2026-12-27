import { Suspense } from "react";
import { connection } from "next/server";
import { FeedList } from "@/components/feed-list";
import { WeeklyBrief } from "@/components/weekly-brief";
import { feedCoverage, feedPage } from "@/lib/feed";
import { Rss } from "lucide-react";

export const metadata = {
  title: "AI policy feed · Lobbied",
  description: "Follow AI legislation, lobbying, federal actions and campaign spending, with links to the original records.",
};

export default function FeedPage() {
  return (
    <main className="mx-auto w-full max-w-[850px] px-4 py-5 sm:px-6 sm:py-9">
      <div className="flex items-center justify-between gap-2">
        <h1 className="font-heading text-[26px] font-extrabold tracking-tight sm:text-[30px]">
          AI policy feed<span className="text-primary">.</span>
        </h1>
        <a href="/feed.xml" className="inline-flex min-h-11 items-center gap-1.5 text-[13px] font-medium text-muted-foreground hover:text-primary">
          <Rss aria-hidden size={15} />RSS
        </a>
      </div>
      <Suspense fallback={<p>Loading updates…</p>}><CurrentFeed /></Suspense>
    </main>
  );
}

async function CurrentFeed() {
  await connection();
  return (
    <>
      <WeeklyBrief />
      <FeedList initial={feedPage()} coverage={feedCoverage()} />
    </>
  );
}

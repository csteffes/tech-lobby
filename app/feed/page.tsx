import { FeedList } from "@/components/feed-list";
import { PageHeading } from "@/components/ui-bits";
import { feedItems } from "@/lib/feed";

export const metadata = {
  title: "Feed · Congress Tracker",
  description: "New AI lobbying filings, campaign money, bills and federal actions, newest first.",
};

export default function FeedPage() {
  const items = feedItems();
  return (
    <main className="page-shell gap-6">
      <PageHeading eyebrow="Newest first" title="What changed">
        Lobbying filings from the latest quarter, AI super PAC spending and donors, AI bills that moved, and
        federal actions. Every item links to the official record. Subscribe with the{" "}
        <a href="/feed.xml" className="underline underline-offset-2">
          RSS feed
        </a>
        .
      </PageHeading>
      <FeedList items={items} />
    </main>
  );
}

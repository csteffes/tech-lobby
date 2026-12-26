import { FeedList } from "@/components/feed-list";
import { PageHeading } from "@/components/ui-bits";
import { feedItems } from "@/lib/feed";

export const metadata = {
  title: "Feed · Lobbied",
  description: "New AI lobbying filings, campaign money, bills and federal actions, newest first.",
};

export default function FeedPage() {
  const items = feedItems();
  return (
    <main className="page-shell gap-6">
      <PageHeading title="Activity feed">
        Follow new filings, campaign spending, bill actions and federal decisions. <a href="/feed.xml" className="text-primary hover:underline">Subscribe via RSS</a>.
      </PageHeading>
      <FeedList items={items} />
    </main>
  );
}

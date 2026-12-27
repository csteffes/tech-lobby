import Link from "next/link";
import { PageHeading } from "@/components/ui-bits";
import { insightArchive } from "@/lib/insight-archive";
import { ArchiveList } from "./archive-list";

export const metadata = {
  title: "Network insights · Lobbied",
  description: "Explore the lobbyists, firms and bills connecting tech companies in federal disclosures.",
  alternates: { canonical: "/research/insights" },
};

export default function InsightsPage() {
  return (
    <main className="page-shell gap-7">
      <nav aria-label="Research" className="flex flex-wrap justify-between gap-2 text-sm font-medium text-primary">
        <Link href="/research" className="hover:underline">← Research</Link>
        <Link href="/research/lobbying-map" className="hover:underline">The Lobbying Network →</Link>
      </nav>
      <PageHeading title="Network insights">
        Explore the people, firms and bills connecting tech companies on Capitol Hill.
        Each story links to the federal disclosures behind it.
      </PageHeading>
      <ArchiveList items={insightArchive().map(({ summary }) => summary)} />
    </main>
  );
}

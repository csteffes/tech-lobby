import Link from "next/link";
import { Suspense } from "react";
import { LobbyingMap } from "@/components/lobbying-map";
import { getLobbyingMap } from "@/lib/lobbying-map";
import { getNetworkResearch } from "@/lib/network-research";
import { snapshot } from "@/lib/snapshot";

export const metadata = {
  title: "The Lobbying Network · Lobbied",
  description: "Compare tech companies, track changes in their outside lobbying firms and read four quarters of federal disclosures.",
};

type Props = { searchParams: Promise<{ period?: string }> };

export default function LobbyingMapPage({ searchParams }: Props) {
  return (
    <main className="page-shell gap-5">
      <div className="flex flex-wrap justify-between gap-2 text-sm text-primary">
        <Link href="/research" className="hover:underline">← Research</Link>
        <Link href="/research/insights" className="font-semibold hover:underline">View all insights →</Link>
      </div>
      <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Loading the lobbying map…</p>}>
        <MapContent searchParams={searchParams} />
      </Suspense>
      <details id="method" className="scroll-mt-20 border-t text-sm">
        <summary className="w-fit cursor-pointer py-4 font-semibold text-primary hover:underline">How we count shared clients</summary>
        <div className="max-w-3xl space-y-3 leading-6 text-muted-foreground">
          <p>The network uses federal reports classified as AI-related in Lobbied’s data that list the House, Senate or both.
            We include outside firms representing tech companies and venture firms. We exclude in-house
            and agency-only filings. A report can list Congress on a different issue or lack a matching AI phrase in its activity text.</p>
          <p>For lobbyists and issue areas, we require an AI term and the House or Senate on the same
            activity entry. We check federal lobbyist IDs when available and flag name-only matches within
            a firm. Bill references cover the full filing. None of these records identifies a lawmaker
            contacted or establishes a position on a bill by itself.</p>
          <p>Two distinct firms must report for the same client in the same quarter. Each firm gets one
            count per shared client, even if several firms or quarters overlap. The four-quarter total
            counts distinct clients across the period. We group related client names under the same
            company profile and show the client as filed alongside each report.</p>
          <p>When comparing companies we count each firm that reported for both clients in the same
            quarter, even if it was their only firm. Each dot beside a client represents another
            firm with at least one matching quarter. Dashed lines indicate a reporting relationship
            with no same-quarter overlap. Search includes firms and clients with no overlap.
            A missing report doesn’t establish when a contract began or ended. Sharing a client alone
            doesn’t establish coordination or agreement.</p>
          <Link className="font-semibold text-primary hover:underline" href="/method">Read our methodology →</Link>
        </div>
      </details>
    </main>
  );
}

async function MapContent({ searchParams }: Props) {
  const { period } = await searchParams;
  const data = getLobbyingMap(period);
  const windows = snapshot.periods.slice(3).map(({ id, label }, i) => ({
    id, label: `${snapshot.periods[i].label} – ${label}`,
  })).reverse();
  if (!data) {
    return (
      <section className="space-y-3">
        <h1 className="font-heading text-3xl font-extrabold">The Lobbying Network</h1>
        <p>Four reported quarters are unavailable for this date.</p>
        {windows.length > 0 && <Link href="/research/lobbying-map" className="text-primary hover:underline">View the latest four quarters →</Link>}
      </section>
    );
  }
  if (!data.links.length) return <p>No qualifying reports in this four-quarter window.</p>;
  return <LobbyingMap key={data.periods[3].id} data={data} windows={windows} research={getNetworkResearch(data)} />;
}

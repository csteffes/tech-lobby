import Link from "next/link";
import { Suspense } from "react";
import { LoadingState } from "@/components/loading-state";
import { LobbyingMap } from "@/components/lobbying-map";
import { getLobbyingMap } from "@/lib/lobbying-map";
import { snapshot } from "@/lib/snapshot";

export const metadata = {
  title: "Shared lobbying firms · Lobbied",
  description: "See which lobbying firms share tech clients in reports that mention AI and list Congress. Explore four quarters of filings.",
};

type Props = { searchParams: Promise<{ period?: string }> };

export default function LobbyingMapPage({ searchParams }: Props) {
  return (
    <main className="page-shell gap-5">
      <Link href="/research" className="w-fit text-sm text-primary hover:underline">← Research</Link>
      <Suspense fallback={<LoadingState label="Loading the lobbying map…" />}>
        <MapContent searchParams={searchParams} />
      </Suspense>
      <details className="border-t text-sm">
        <summary className="w-fit cursor-pointer py-4 font-semibold text-primary hover:underline">How we count shared clients</summary>
        <div className="max-w-3xl space-y-3 leading-6 text-muted-foreground">
          <p>We use federal lobbying reports that mention AI and list the House, Senate or both.
            We include outside firms representing tech companies and venture firms. We exclude in-house
            and agency-only filings. A report can cover several issues without specifying which one a firm discussed with Congress.</p>
          <p>Two distinct firms must report for the same client in the same quarter. Each firm gets one
            count per shared client, even if several firms or quarters overlap. The four-quarter total
            counts distinct clients across the period. We group related client names under the same
            company profile and show the client as filed alongside each report.</p>
          <p>The overview shows selected connections. Search includes firms and clients with no overlap.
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
        <h1 className="font-heading text-3xl font-extrabold">Shared lobbying firms</h1>
        <p>Four reported quarters are unavailable for this date.</p>
        {windows.length > 0 && <Link href="/research/lobbying-map" className="text-primary hover:underline">View the latest four quarters →</Link>}
      </section>
    );
  }
  return <LobbyingMap key={data.periods[3].id} data={data} windows={windows} />;
}

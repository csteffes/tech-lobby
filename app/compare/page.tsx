import { Suspense } from "react";
import { CompareBoard } from "@/components/compare-board";
import { LoadingState } from "@/components/loading-state";
import { PageHeading } from "@/components/ui-bits";
import { evidence, issues, positionedOrgs } from "@/lib/evidence";

export const metadata = {
  title: "Compare positions · Lobbied",
  description: "Where technology companies, venture firms, trade groups and nonprofits agree and disagree on AI policy, with the source for each position.",
};

export default function ComparePage() {
  return (
    <main className="page-shell gap-6">
      <PageHeading title="Compare AI policy positions">
        Select a position to see the latest statement, date and source. A dash means we found no documented position.
      </PageHeading>
      <Suspense fallback={<LoadingState label="Loading comparison…" />}>
        <CompareBoard orgs={positionedOrgs()} issues={issues} positions={evidence.latestPositions} />
      </Suspense>
      <p className="max-w-3xl text-xs leading-5 text-muted-foreground">
        We use each organization’s own statements and signed filings. Trade group membership alone doesn’t establish a position.
        {evidence.meta.quotesChecked ? " Every quote on this page was checked against the cited source." : ""}
      </p>
    </main>
  );
}

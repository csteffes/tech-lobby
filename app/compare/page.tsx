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
      <PageHeading eyebrow="Industry positions" title="Where they agree and disagree">
        Each cell is the organization&apos;s most recent documented position on the proposition in that row. A blank
        cell means this site has no sourced statement, which is not the same as having no position. Select any
        organizations and open a cell to read the quote and its source. Positions can change; the date is the date of
        the statement.
      </PageHeading>
      <Suspense fallback={<LoadingState label="Loading comparison…" />}>
        <CompareBoard orgs={positionedOrgs()} issues={issues} positions={evidence.latestPositions} />
      </Suspense>
      <p className="max-w-3xl text-xs leading-5 text-muted-foreground">
        Membership in a trade association is not treated as agreement with that association&apos;s positions. Only a
        statement by the organization itself, or a filing it signed, counts as its position.
        {evidence.meta.quotesChecked ? " Every quote on this page was checked against the cited source." : ""}
      </p>
    </main>
  );
}

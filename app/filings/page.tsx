import { Suspense } from "react";
import { FilingSearch } from "@/components/filing-search";
import { FilterSelect } from "@/components/filter-select";
import { LoadingState } from "@/components/loading-state";
import { PageHeading } from "@/components/ui-bits";
import { directoryFilters, directoryPeriods, matchesChamber, type DirectoryParams } from "@/lib/directory";
import { SCOPE_OPTIONS } from "@/lib/format";
import { withQuery } from "@/lib/query";
import { matchesScope, snapshot } from "@/lib/snapshot";

export const metadata = {
  title: "Filing search · Lobbied",
  description: "Search federal lobbying filings that discuss AI and open the original LDA.gov record.",
};

type Props = { searchParams: Promise<DirectoryParams> };

export default function FilingsPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<LoadingState label="Loading filings…" />}>
      <FilingsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function FilingsContent({ searchParams }: Props) {
  const params = await searchParams;
  // A direct visit includes agencies. Links from a ranking carry its chamber.
  const { period, scope, chamber, window } = directoryFilters({ ...params, chamber: params.chamber ?? "any" });
  const periods = directoryPeriods(period, window);
  const labels = Object.fromEntries(periods.map((p) => [p.id, p.label]));
  const filings = snapshot.filings.filter((f) =>
    labels[f.periodId] && matchesChamber(f, chamber) &&
    (scope === "tech-association" ? f.orgType === scope : matchesScope(f.orgType, scope)),
  );
  const range = periods.length > 1 ? `${periods[0].label} – ${periods.at(-1)?.label}` : labels[period];
  const context = { period, scope, chamber, window: window === "quarter" ? undefined : window };
  const href = (change: DirectoryParams) => withQuery("/filings", { ...context, ...change });
  return (
    <main className="page-shell gap-5">
      <PageHeading title={`AI filings · ${range}`}>
        Search federal lobbying reports that mention AI. Open the original for the full issue text.
        Fees paid to outside firms can already be included in a client’s expenses.
      </PageHeading>
      <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2 md:flex md:flex-wrap">
        <FilterSelect label="Quarter" value={period} options={[...snapshot.periods].reverse().map((p) => ({
          value: p.id, label: p.label, href: href({ period: p.id }),
        }))} />
        <FilterSelect label="Organizations" value={scope} options={[
          ...SCOPE_OPTIONS, { id: "tech-association", label: "Trade groups" },
        ].map(({ id, label }) => ({
          value: id, label, href: href({ scope: id }),
        }))} />
        <FilterSelect label="Contact" value={chamber} options={[
          ["any", "All contacts"], ["congress", "Congress"], ["house", "House"], ["senate", "Senate"],
        ].map(([id, label]) => ({ value: id, label, href: href({ chamber: id }) }))} />
        <FilterSelect label="Period" value={window} options={[
          ["quarter", "One quarter"], ["trailing4", "Last 4 quarters"], ["all", "Since Q1 2025"],
        ].filter(([id]) => directoryPeriods(period, id).length).map(([id, label]) => ({
          value: id, label, href: href({ window: id }),
        }))} />
      </div>
      <FilingSearch
        companyFilters={scope !== "tech-association"}
        filings={filings} view={{ scope, chamber }} periodLabels={periods.length > 1 ? labels : undefined}
        emptyLabel="No AI filings matched these filters."
      />
    </main>
  );
}

import { Suspense } from "react";
import { FilingSearch } from "@/components/filing-search";
import { FilterSelect } from "@/components/filter-select";
import { LoadingState } from "@/components/loading-state";
import { PageHeading } from "@/components/ui-bits";
import { SCOPE_OPTIONS, scopeLabel } from "@/lib/format";
import { scopeParam, withQuery } from "@/lib/query";
import {
  filingsForPeriod,
  periodLabel,
  resolvePeriod,
  resolveScope,
  snapshot,
} from "@/lib/snapshot";

export const metadata = {
  title: "Filing search · Lobbied",
  description: "Search federal lobbying filings that discuss AI, with the matching issue text and the original LDA.gov record.",
};

export default function FilingsPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; scope?: string }>;
}) {
  return (
    <Suspense fallback={<LoadingState label="Loading filings…" />}>
      <FilingsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function FilingsContent({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; scope?: string }>;
}) {
  const params = await searchParams;
  const periodId = resolvePeriod(params.period);
  const scope = resolveScope(params.scope);
  const filings = filingsForPeriod(periodId, scope);

  return (
    <main className="page-shell gap-6">
      <PageHeading eyebrow="Raw lobbying filings" title={`AI filings in ${periodLabel(periodId)}`}>
        Search the matched disclosures, then open an organization or the original LDA.gov filing. When the stored
        excerpt contains the AI phrase, the excerpt is centered on that match and the phrase is highlighted. Some stored
        excerpts stop before the phrase; those rows say so and keep the original filing link. Scope is {scopeLabel(scope).toLowerCase()}.
      </PageHeading>
      <div className="flex flex-col gap-3 sm:flex-row">
        <FilterSelect
          label="Quarter"
          value={periodId}
          options={snapshot.periods.map((period) => ({
            value: period.id,
            label: period.label,
            href: withQuery("/filings", { period: period.id, scope: scopeParam(scope) }),
          }))}
        />
        <FilterSelect
          label="Organizations"
          value={scope}
          options={SCOPE_OPTIONS.map((option) => ({
            value: option.id,
            label: option.label,
            href: withQuery("/filings", { period: periodId, scope: option.id === "tech-company" ? undefined : option.id }),
          }))}
        />
      </div>
      <p className="text-sm text-muted-foreground">
        {filings.length.toLocaleString()} matched {filings.length === 1 ? "filing" : "filings"} in this view.
      </p>
      <FilingSearch
        filings={filings}
        emptyLabel={`No AI filings matched this view in ${periodLabel(periodId)}.`}
      />
    </main>
  );
}

import Link from "next/link";
import { Suspense } from "react";
import { CompaniesTable } from "@/components/companies-table";
import { LoadingState } from "@/components/loading-state";
import { PageHeading } from "@/components/ui-bits";
import { directoryFilters, directoryPeriods, directoryRows, withDirectoryDefaults, type DirectoryParams } from "@/lib/directory";
import { companyDashboard } from "@/lib/company-dashboard";
import { withQuery } from "@/lib/query";
import { snapshot } from "@/lib/snapshot";

export const metadata = {
  title: "Companies · Lobbied",
  description: "Rank organizations by lobbying totals, growth or filings that discuss AI.",
};

type Props = { searchParams: Promise<DirectoryParams> };

export default function CompaniesPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<LoadingState label="Loading company rankings…" />}>
      <CompaniesContent searchParams={searchParams} />
    </Suspense>
  );
}

async function CompaniesContent({ searchParams }: Props) {
  const filters = directoryFilters(withDirectoryDefaults(await searchParams));
  const { period, scope, chamber, window } = filters;
  const periods = directoryPeriods(period, window);
  const context = { period, scope, chamber, window: window === "quarter" ? undefined : window };

  return (
    <main className="page-shell gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeading title="Companies">
          All-issue lobbying in quarters with AI disclosures. Tech includes venture firms.
        </PageHeading>
        <nav aria-label="Related lobbying data" className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium text-primary">
          <Link className="hover:underline" href={withQuery("/firms", context)}>Lobbying firms</Link>
          <Link className="hover:underline" href={withQuery("/trends", { ...context, window: window === "quarter" ? undefined : window })}>Trends</Link>
          <Link className="hover:underline" href={withQuery("/filings", context)}>Filings</Link>
        </nav>
      </div>
      <CompaniesTable
        rows={directoryRows(filters)}
        dashboard={companyDashboard(filters)}
        filters={filters}
        periods={snapshot.periods}
        range={periods.map((item) => item.label)}
      />
    </main>
  );
}

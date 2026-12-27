import Link from "next/link";
import { Suspense } from "react";
import { FilterSelect } from "@/components/filter-select";
import { FirmsTable } from "@/components/firms-table";
import { LobbyingMapLink } from "@/components/lobbying-map-preview";
import { PageHeading } from "@/components/ui-bits";
import { directoryPeriods, withDirectoryDefaults, type DirectoryParams } from "@/lib/directory";
import { firmFilters, firmsForScope } from "@/lib/firms";
import { compareCompanyPriority } from "@/lib/company-priority";
import { formatRankedMoney } from "@/lib/format";
import { withQuery } from "@/lib/query";
import { periodLabel, snapshot } from "@/lib/snapshot";
import { LoadingState } from "@/components/loading-state";

export const metadata = {
  title: "Lobbying firms · Lobbied",
  description: "Outside lobbying firms, their reported fees and the clients they represented on AI-related filings.",
};

type Props = { searchParams: Promise<DirectoryParams> };

export default function FirmsPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<LoadingState label="Loading lobbying firms…" />}>
      <FirmsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function FirmsContent({ searchParams }: Props) {
  const filters = firmFilters(withDirectoryDefaults(await searchParams));
  const { scope, period, window, chamber } = filters;
  const firms = firmsForScope(scope, filters);
  const periods = directoryPeriods(period, window);
  const end = periodLabel(period);
  const dates = periods.length > 1 ? `${periods[0].label} – ${end}` : end;
  const income = firms.reduce<number | null>((total, firm) =>
    firm.income == null ? total : (total ?? 0) + firm.income, null);
  const link = (field: string, value: string) => withQuery("/firms", { ...filters, [field]: value });
  const windows = [["quarter", "One quarter"], ["all", `Since ${snapshot.periods[0]?.label}`]];
  if (directoryPeriods(period, "trailing4").length) windows.push(["trailing4", "Last 4 quarters"]);

  return (
    <main className="page-shell gap-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Link href={withQuery("/companies", filters)} className="text-sm text-primary hover:underline">← Companies</Link>
        <LobbyingMapLink period={period} />
      </div>
      <PageHeading title="Lobbying firms">
        Outside firms report fees for all issues on filings that mention AI. These records show who hired each firm
        and which bills it named. They cannot establish who changed a vote.
      </PageHeading>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <FilterSelect label="Clients" value={scope} options={[
          ["tech-company", "Tech"], ["tech-association", "Trade groups"],
          ["tech-all", "Tech + trade groups"], ["all", "All organizations"],
        ].map(([value, label]) => ({ value, label, href: link("scope", value) }))} />
        <FilterSelect label="Contact" value={chamber} options={[
          ["any", "All contacts"], ["congress", "Congress"], ["house", "House"], ["senate", "Senate"],
        ].map(([value, label]) => ({ value, label, href: link("chamber", value) }))} />
        <FilterSelect label="Ending quarter" value={period} options={[...snapshot.periods].reverse().map((item) => ({
          value: item.id, label: item.label, href: link("period", item.id),
        }))} />
        <FilterSelect label="Timeframe" value={window} options={windows.map(([value, label]) => ({
          value, label, href: link("window", value),
        }))} />
      </div>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t pt-4">
        <h2 className="font-heading text-2xl font-extrabold">{dates}</h2>
        <p className="text-sm text-muted-foreground">
          {firms.length} {firms.length === 1 ? "firm" : "firms"} · {income == null ? "No reported fees" : `${formatRankedMoney(income)} in reported fees`}
        </p>
      </div>
      <FirmsTable
        key={`${period}-${scope}-${window}-${chamber}`}
        filters={filters}
        end={end}
        firms={firms.map(({ name, slug, registrantName, income, latestIncome, clientCount, filingCount, clients }) => ({
          name, slug, registrantName, income, latestIncome, clientCount, filingCount,
          clients: [...clients].sort((a, b) => compareCompanyPriority(a.slug, b.slug)).map(client => client.name),
        }))}
      />
    </main>
  );
}

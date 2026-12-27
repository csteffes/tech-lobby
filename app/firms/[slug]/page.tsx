import { correction, RetiredProfile } from "@/components/retired-profile";
import { researchMetadata } from "@/lib/research-card";
import Link from "next/link";
import { Supplement } from "@/components/nonprofit-links";
import { FirmElection } from "@/components/nonprofit-election";
import { nonprofitBySlug, nonprofitHref } from "@/lib/nonprofits";
import { Suspense } from "react";
import { CompanyIdentity } from "@/components/company-logo";
import { CompanyPin } from "@/components/company-priority";
import { FilingSearch } from "@/components/filing-search";
import { LobbyingMapLink } from "@/components/lobbying-map-preview";
import { TrendBars } from "@/components/trend-bars";
import { PageHeading, Pill, Stat } from "@/components/ui-bits";
import { billBySlug, billLabel, stageLabel } from "@/lib/congress";
import { directoryPeriods, withDirectoryDefaults, type DirectoryParams } from "@/lib/directory";
import { issueName, outcomeLabel } from "@/lib/evidence";
import { filingsForFirm, firmBySlug, firmFilters, firmsForScope, objectivesForFirm } from "@/lib/firms";
import { formatDateShort, formatMoney, formatRankedMoney, orgTypeLabel, scopeLabel } from "@/lib/format";
import { withQuery } from "@/lib/query";
import { periodLabel, snapshot } from "@/lib/snapshot";
import { LoadingState } from "@/components/loading-state";

export function generateStaticParams() {
  return firmsForScope("all").map((firm) => ({ slug: firm.slug }));
}

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<DirectoryParams> };

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const archived = correction("firms", slug);
  if (archived) return { title: archived.name + " · Filing correction · Lobbied" };
  return researchMetadata("firms", slug);
}

export default function FirmPage(props: Props) {
  return (
    <Suspense fallback={<LoadingState label="Loading firm profile…" />}>
      <FirmContent {...props} />
    </Suspense>
  );
}

async function FirmContent({ params, searchParams }: Props) {
  const { slug } = await params;
  const filters = firmFilters(withDirectoryDefaults(await searchParams));
  const { scope, chamber, window, period } = filters;
  const firm = firmBySlug(slug, scope, filters);
  const directory = withQuery("/firms", filters);
  const fullHistory = withQuery(`/firms/${slug}`, { window: "all" });
  const periods = directoryPeriods(period, window);
  const latest = periodLabel(period);
  const dates = periods.length > 1 ? `${periods[0].label} – ${latest}` : latest;
  const range = window === "trailing4" ? `Last 4 quarters · ${dates}` : dates;
  if (!firm) {
    const unfiltered = firmBySlug(slug);
    if (!unfiltered) return <RetiredProfile section="firms" slug={slug} />;
    return (
      <main className="page-shell gap-5">
        <Link href={directory} className="text-sm text-primary hover:underline">← Lobbying firms</Link>
        <PageHeading eyebrow={range} title={unfiltered.name}>No filings match the selected filters.</PageHeading>
        <Supplement slug={slug} filters={filters} firm />
        <Link href={fullHistory} className="text-primary hover:underline">View all filings for this firm</Link>
      </main>
    );
  }

  const filings = filingsForFirm(firm.registrantName, scope, filters);
  const contact = { congress: "Congress", house: "House", senate: "Senate", any: "All contacts" }[chamber];
  const clients = scope === "tech-association" ? "Tech trade groups" : scopeLabel(scope);
  const trend = periods.map((item) => ({
    periodId: item.id,
    label: item.label,
    amount: firm.byPeriod[item.id]?.income ?? null,
  }));
  const periodLabels = Object.fromEntries(periods.map((item) => [item.id, item.label]));
  const historical = period !== snapshot.latestPeriodId;
  const [year, quarter] = period.split("-q");
  const cutoff = `${year}-${String(Number(quarter) * 3).padStart(2, "0")}`;
  const objectives = objectivesForFirm(firm).filter(({ objective }) =>
    !historical || (objective.date.length >= 7 && objective.date.slice(0, 7) <= cutoff));
  const companyLink = (id: string) => withQuery(`/companies/${id}`, filters);

  return (
    <main className="page-shell gap-6">
      <div className="flex flex-wrap justify-between gap-2 text-sm text-primary">
        <Link href={directory} className="hover:underline">← Lobbying firms</Link>
        {scope !== "all" || chamber !== "any" || window !== "all" || historical ? (
          <Link href={fullHistory} className="hover:underline">Show full history</Link>
        ) : periods.length >= 4 ? (
          <Link href={`/firms/${slug}`} className="hover:underline">Last 4 quarters</Link>
        ) : null}
      </div>
      <PageHeading eyebrow={`${range} · ${clients} · ${contact}`} title={firm.name}>
        Reported fees cover every issue on filings that mention AI.
        {firm.unreportedCount ? ` ${firm.unreportedCount} of ${firm.filingCount} filings have no exact fee.` : ""}
      </PageHeading>

      <Supplement slug={slug} filters={filters} firm />
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Reported income" value={firm.income == null ? "No exact amount" : formatRankedMoney(firm.income)} />
        <Stat label="Clients" value={firm.clientCount} />
        <Stat label="Filings" value={firm.filingCount} />
        <Stat label={`Returning clients in ${latest}`}
          value={firm.priorClientCount > 0 ? `${firm.retainedClients} of ${firm.priorClientCount}` : "—"}
          note={firm.priorClientCount > 0 ? "Clients who also appeared the previous quarter" : "No prior-quarter clients to compare"}
        />
      </section>

      {trend.length > 1 ? (
        <section className="min-w-0 space-y-3">
          <h2 className="font-heading text-2xl font-extrabold">Quarterly income</h2>
          <TrendBars values={trend} selectedPeriodId={period} showValues />
          {trend.some((row) => row.amount == null) ? <p className="text-xs text-muted-foreground">A dash means no reported amount.</p> : null}
        </section>
      ) : null}

      <section className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-heading text-2xl font-extrabold">Clients represented</h2>
          <LobbyingMapLink period={period} firm={slug} />
        </div>
        <table className="w-full table-fixed text-left text-sm">
          <thead className="border-y text-xs text-muted-foreground">
            <tr>
              <th className="py-2 font-medium">Client</th>
              <th className="hidden w-44 font-medium md:table-cell">Type</th>
              <th className="w-12 text-right font-medium sm:w-20">Filings</th>
              {trend.length > 1 ? <th className="hidden w-20 text-right font-medium sm:table-cell">Quarters</th> : null}
              <th className="w-24 text-right font-medium sm:w-32">Income</th>
            </tr>
          </thead>
          <tbody className="divide-y border-b">
            {firm.clients.map((client) => (
              <tr key={client.slug}>
                <td className="py-2 pr-2">
                  <span className="inline-flex max-w-full items-center gap-1.5 align-middle">
                    <CompanyIdentity slug={client.slug} name={client.name} href={companyLink(client.slug)} nameClassName="[overflow-wrap:anywhere]" />
                    <CompanyPin slug={client.slug} />
                  </span>
                  {nonprofitBySlug(client.slug) && (
                    <Link href={nonprofitHref(client.slug)} className="home-link mt-1 block">Nonprofit funding →</Link>
                  )}
                </td>
                <td className="hidden text-muted-foreground md:table-cell">{nonprofitBySlug(client.slug) ? "Nonprofit" : orgTypeLabel(client.orgType)}</td>
                <td className="text-right">{client.filingCount}</td>
                {trend.length > 1 ? <td className="hidden text-right sm:table-cell">{client.periods}</td> : null}
                <td className="text-right" title={formatMoney(client.income)}>
                  {client.income == null ? <span className="text-xs text-muted-foreground">No exact amount</span> : formatRankedMoney(client.income)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <FirmElection slug={firm.slug} />

      {firm.bills.length ? (
        <section className="space-y-3">
          <h2 className="font-heading text-2xl font-extrabold">Bills named in filings</h2>
          <ul className="divide-y text-sm">
            {firm.bills.map((id) => {
              const bill = billBySlug(id);
              return (
                <li key={id} className="flex flex-wrap items-center gap-2 py-2">
                  <Link href={`/bills/${id}`} className="font-semibold text-primary hover:underline">{billLabel(id)}</Link>
                  {bill && !historical ? <Pill>{stageLabel(bill.stage)}</Pill> : null}
                  <span>{bill?.title}</span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {objectives.length ? (
        <details className="border-t pt-4">
          <summary className="cursor-pointer font-heading text-xl font-extrabold">Client policy requests ({objectives.length})</summary>
          <p className="mt-2 text-sm text-muted-foreground">
            These requests come from the clients’ public records. Filings cannot establish whether the firm caused an outcome.
          </p>
          <ul className="divide-y text-sm">
            {objectives.map(({ objective, requesterName, requesterHref, represented }) => (
              <li key={objective.id} className="space-y-2 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  {requesterHref ? <Link href={requesterHref} className="font-medium hover:underline">{requesterName}</Link> : requesterName}
                  <span className="text-xs text-muted-foreground">{formatDateShort(objective.date)} · {issueName(objective.issue)}</span>
                  {!historical ? <Pill>{outcomeLabel(objective.textOutcome)}</Pill> : null}
                </div>
                <Link href={`/objectives/${objective.id}`} className="block text-primary hover:underline">{objective.request}</Link>
                <p className="text-xs text-muted-foreground">
                  Represented clients{" · "}
                  {represented.map((client, index) => (
                    <span key={client.slug}>
                      {index > 0 ? ", " : ""}
                      <Link href={companyLink(client.slug)} className="hover:underline">{client.name}</Link>
                      {client.role === "supporter" ? " (supporter)" : ""}
                    </span>
                  ))}
                </p>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <section className="min-w-0 space-y-3">
        <h2 className="font-heading text-2xl font-extrabold">Filings ({filings.length})</h2>
        <FilingSearch filings={filings} view={{ scope, chamber }} emptyLabel="No filings match that search." periodLabels={periodLabels} />
      </section>
    </main>
  );
}

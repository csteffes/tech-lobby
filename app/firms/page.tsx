import Link from "next/link";
import { Suspense } from "react";
import { FirmsTable } from "@/components/firms-table";
import { ScrollRow } from "@/components/scroll-row";
import { PageHeading, Stat } from "@/components/ui-bits";
import { firmsForScope } from "@/lib/firms";
import { formatCompactMoney, SCOPE_OPTIONS, scopeLabel, type ScopeId } from "@/lib/format";
import { periodLabel, snapshot } from "@/lib/snapshot";
import { LoadingState } from "@/components/loading-state";

export const metadata = {
  title: "Lobbying firms · Lobbied",
  description: "Outside lobbying firms filing on AI: reported income, clients, and what the disclosures do not show.",
};

function resolveFirmScope(scope?: string): ScopeId {
  if (scope === "tech-company" || scope === "tech-all" || scope === "all") return scope;
  return "all";
}

export default function FirmsPage({ searchParams }: { searchParams: Promise<{ scope?: string }> }) {
  return (
    <Suspense fallback={<LoadingState label="Loading lobbying firms…" />}>
      <FirmsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function FirmsContent({ searchParams }: { searchParams: Promise<{ scope?: string }> }) {
  const params = await searchParams;
  const scope = resolveFirmScope(params.scope);
  const firms = firmsForScope(scope);
  const latest = periodLabel(snapshot.latestPeriodId);
  const income = firms.reduce((sum, firm) => sum + firm.income, 0);
  const byClients = [...firms].sort((a, b) => b.clientCount - a.clientCount || b.income - a.income)[0];
  const byFilings = [...firms].sort((a, b) => b.filingCount - a.filingCount || b.income - a.income)[0];
  const leader = firms[0];

  return (
    <main className="page-shell gap-6">
      <PageHeading eyebrow="Outside firms" title="Lobbying firms on AI">
        These are outside firms that filed for a client whose specific-issue text discusses AI. Income is the
        firm&apos;s reported fee for every issue in that filing, not an AI-only fee. In-house expense reports are
        left out, because those totals already include outside-firm fees.
      </PageHeading>

      <ScrollRow wrap>
        {SCOPE_OPTIONS.map((option) => (
          <Link
            key={option.id}
            href={`/firms?scope=${option.id}`}
            title={option.description}
            className={
              scope === option.id
                ? "border-b-2 border-foreground py-2 text-sm font-semibold whitespace-nowrap text-foreground"
                : "border-b-2 border-transparent py-2 text-sm font-semibold whitespace-nowrap text-muted-foreground hover:text-foreground"
            }
          >
            {option.label}
          </Link>
        ))}
      </ScrollRow>
      <p className="text-sm text-muted-foreground">Showing firms for {scopeLabel(scope).toLowerCase()}.</p>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Firms" value={firms.length} note={`${latest} is the latest quarter`} />
        <Stat
          label="Reported firm income"
          value={formatCompactMoney(income)}
          note="All-issue income on filings that discuss AI"
        />
        <Stat
          label="Most income"
          value={leader ? leader.name : "—"}
          note={leader ? formatCompactMoney(leader.income) : undefined}
          href={leader ? `/firms/${leader.slug}` : undefined}
        />
        <Stat
          label="Most clients"
          value={byClients ? byClients.name : "—"}
          note={byClients ? `${byClients.clientCount} clients` : undefined}
          href={byClients ? `/firms/${byClients.slug}` : undefined}
        />
      </section>

      <section className="max-w-3xl space-y-2 text-sm leading-6 text-muted-foreground">
        <h2 className="font-heading text-2xl font-extrabold text-foreground">How effective are they?</h2>
        <p>
          Lobbying disclosures do not record whether a firm changed a bill, a vote, or an agency decision. There is
          no official win rate, and this site does not invent one. A firm can look busy because it files often, and a
          client can keep the same firm without any public result.
        </p>
        <p>
          Each firm page shows what the record does contain: the clients it represented, whether those clients
          returned the next quarter, bills named in the firm&apos;s own filings, and documented policy requests by
          those clients. A named bill or a later change in the text is not evidence that the firm caused it.
        </p>
        {byFilings ? (
          <p>
            By filing count, the most active firm in this view is{" "}
            <Link href={`/firms/${byFilings.slug}`} className="font-medium text-foreground underline-offset-2 hover:underline">
              {byFilings.name}
            </Link>
            , with {byFilings.filingCount} filings.
          </p>
        ) : null}
      </section>

      <FirmsTable firms={firms} />
    </main>
  );
}

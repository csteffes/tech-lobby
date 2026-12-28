import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { CompanyLogo } from "@/components/company-logo";
import { ExactValue } from "@/components/exact-value";
import { SourceLink } from "@/components/ui-bits";
import { ReceiptSources } from "@/components/receipt-sources";
import { cycleQuery, entityName, fec, seatLabel, type IndependentExpenditure, type SuperPacReceipt } from "@/lib/fec";
import { formatDateShort, formatRankedMoney } from "@/lib/format";
import { electionMoney } from "@/lib/nonprofit-election";
import { giftsForNonprofit } from "@/lib/nonprofit-gifts";

function RelatedRecords({ nonprofit }: { nonprofit: boolean }) {
  if (nonprofit) {
    const gifts = giftsForNonprofit("public-first-action").flatMap(g =>
      g.companySlug === "anthropic" && g.donor === "Anthropic" && g.amountKind === "exact" && g.status === "announced"
        ? [{ ...g, amount: g.amount }] : []);
    if (!gifts.length) return null;
    return (
      <>
        <Link href="/companies/anthropic" className="inline-flex items-center gap-2 font-semibold hover:underline">
          <CompanyLogo slug="anthropic" name="Anthropic" /> Anthropic
        </Link>
        <p>Anthropic restricted its gifts to Public First Action to exclude use in candidate elections. These announcements cannot be counted as PAC funding.</p>
        {gifts.map(g => (
          <div key={g.id}><SourceLink href={g.sources[0].url}>{formatDateShort(g.date)} · {electionMoney(g.amount)} announced</SourceLink></div>
        ))}
      </>
    );
  }
  const donor = fec.superPacReceipts.find(r => r.committee === "leading-the-future" && r.contributor === "Greg Brockman" && r.kind === "individual");
  if (!donor) return null;
  return (
    <>
      <strong>Greg Brockman</strong>
      <p>Leading the Future reported a personal contribution from Brockman, who listed OpenAI as his employer. The record does not tie his gift to a specific race.</p>
      <ReceiptSources receipt={donor}>{formatDateShort(donor.last)} · {electionMoney(donor.amount)} received</ReceiptSources>
    </>
  );
}

function Committee({ spending, receipt, high }: {
  spending: IndependentExpenditure; receipt: SuperPacReceipt; high: number;
}) {
  const nonprofit = receipt.contributor === "Public First Action";
  const supports = spending.side === "support";
  return (
    <article className="min-w-0 py-5 first:pl-0 last:pr-0 md:px-7">
      <h3 className="flex flex-wrap items-baseline justify-between gap-2 font-heading text-lg font-bold tracking-tight">
        <Link className="hover:text-primary" href={"/money/" + spending.committee + cycleQuery(fec.cycle)}>{entityName(spending.committee)} →</Link>
        <span className="text-xs font-medium tracking-normal text-muted-foreground">{supports ? "In support" : "In opposition"}</span>
      </h3>
      <div className="mt-3 flex items-center gap-4">
        <strong className="text-2xl font-bold tracking-tight tabular-nums">
          <ExactValue detail={electionMoney(spending.amount)}>{formatRankedMoney(spending.amount)}</ExactValue>
        </strong>
        <div className="h-2.5 grow rounded-sm bg-muted" aria-hidden>
          <div className={"h-full rounded-sm " + (supports ? "bg-primary" : "bg-slate-600")} style={{ width: (spending.amount / high * 100) + "%" }} />
        </div>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-2 text-xs leading-6 text-muted-foreground">
        <SourceLink href={spending.sourceUrl}>Independent spending</SourceLink>
        <span>{formatDateShort(spending.first)} – {formatDateShort(spending.last)}</span>
      </div>
      <div className="mt-4 space-y-1 border-l-2 border-primary/25 pl-3 text-sm leading-6">
        <p className="text-xs font-medium text-muted-foreground">Selected funding received by this PAC · full cycle</p>
        <Link className="font-semibold hover:underline" href={nonprofit ? "/nonprofits/public-first-action#election" : "/money/" + receipt.fromEntity + cycleQuery(fec.cycle)}>
          {receipt.contributor} →
        </Link>
        <div>
          <ReceiptSources receipt={receipt}>{electionMoney(receipt.amount)} in {receipt.count} {nonprofit ? "receipts" : "transfers"}</ReceiptSources>
        </div>
      </div>
      <details className="group mt-3 text-sm">
        <summary className="flex min-h-9 cursor-pointer items-center gap-1 font-medium text-primary">
          {nonprofit ? "What did Anthropic fund?" : "Who funded Leading the Future?"}
          <ChevronDown size={15} aria-hidden className="shrink-0 group-open:rotate-180" />
        </summary>
        <div className="mt-1 space-y-2 bg-[#f2f6ff] p-4 leading-6">
          <RelatedRecords nonprofit={nonprofit} />
        </div>
      </details>
    </article>
  );
}

// A featured race, with each leg read independently from its own record.
// Never apportion a donor's gift to the committee's spending.
export function FundingComparison() {
  const race = fec.independentExpenditures.filter(r => r.candidateId === "H6NY12214");
  const selected = [
    { id: "C00928374", from: "Public First Action" },
    { id: "C00923417", from: "Leading the Future" },
  ].flatMap(({ id, from }) => {
    const spending = race.find(r => r.committeeId === id);
    const receipt = fec.superPacReceipts.find(r => r.committeeId === id && r.contributor === from);
    return spending && receipt ? [{ spending, receipt }] : [];
  });
  if (selected.length !== 2) return null;
  const high = Math.max(...selected.map(r => r.spending.amount));
  const first = selected[0].spending;
  return (
    <section aria-labelledby="race" className="mt-1">
      <p className="mb-1 text-xs font-semibold text-primary">{seatLabel(first)} · 2025–26 cycle</p>
      <h2 id="race" className="font-heading text-2xl font-extrabold">Two PACs on opposite sides of {first.candidate}’s race</h2>
      <div className="mt-4 grid divide-y border-y md:grid-cols-2 md:divide-x md:divide-y-0">
        {selected.map(pair => <Committee key={pair.spending.committeeId} {...pair} high={high} />)}
      </div>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-muted-foreground">
        PACs spent independently of the campaign. Receipts cover each PAC’s broader work.
        These records cannot establish whose dollars paid for a particular ad.
      </p>
    </section>
  );
}

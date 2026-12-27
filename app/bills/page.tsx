import Link from "next/link";
import { Suspense } from "react";
import { BillExplorer, type BillRow } from "@/components/bill-explorer";
import { LoadingState } from "@/components/loading-state";
import { isStandaloneBill } from "@/lib/dashboard";
import { billTies, extraNames, tiePreview } from "@/lib/bill-ties";
import { STAGE_LABEL, STAGE_ORDER, bills, billsRetrievedAt, congressLabel, formatDay, legislatorById, migrations, partyLetter } from "@/lib/congress";
import { billClients, quarterOf } from "@/lib/filing-bills";
import { billTextVersion } from "@/lib/policy-passages";
import { fec } from "@/lib/fec";
import { snapshot } from "@/lib/snapshot";

export const metadata = {
  title: "AI bills in Congress · Lobbied",
  description: "AI-related bills tracked in Congress, their status, shared legislative wording and the clients named in lobbying disclosures.",
};

export default function BillsPage() {
  const rows: BillRow[] = bills.map((bill) => {
    const sponsor = legislatorById(bill.sponsor);
    const clients = billClients(bill.slug);
    const shared = migrations.filter((item) => !item.companion &&
      (item.from === bill.slug || (!item.toVehicle && item.to === bill.slug))).map((item) => {
      const forward = item.from === bill.slug;
      const slug = forward ? item.to : item.from;
      const version = forward
        ? billTextVersion(slug, item.toUrl, item.toVersion)
        : billTextVersion(slug, item.fromUrl, item.fromVersion);
      return {
        slug, label: forward ? item.toLabel : item.fromLabel, larger: item.toVehicle,
        version: version.label, date: formatDay(version.date),
        absent: item.toVehicle && item.absentFrom.some((v) => v.code === "enr"),
      };
    });
    return {
      slug: bill.slug,
      congress: bill.congress,
      label: bill.label,
      title: bill.title,
      officialTitle: bill.officialTitle,
      aliases: bill.aliases,
      stage: bill.stage,
      kind: bill.scope === "provision" ? "provisions" : bill.vehicle ? "larger" : isStandaloneBill(bill) ? "bills" : "resolutions",
      sponsor: sponsor ? `${sponsor.name} (${partyLetter(sponsor.party)}-${sponsor.state})` : (bill.sponsorName ?? ""),
      sponsorParty: sponsor?.party ?? null,
      latestDate: bill.latestAction.date ?? "",
      dateLabel: formatDay(bill.latestAction.date),
      latestText: bill.latestAction.text,
      pending: Boolean(bill.introduced && quarterOf(bill.introduced) > snapshot.latestPeriodId),
      clients: [...clients.keys()],
      ties: tiePreview(billTies(bill, clients)),
      introduced: formatDay(bill.introduced),
      shared,
    };
  });

  const stages = [...STAGE_ORDER].reverse().filter((id) => rows.some((row) => row.stage === id))
    .map((id) => ({ id, label: id === "introduced" ? "Introduced only" : STAGE_LABEL[id] }));
  const names = { ...extraNames, ...Object.fromEntries(snapshot.companies.map((company) => [company.slug, company.name])) };

  return (
    <main className="page-shell gap-3 sm:gap-5">
      <header className="space-y-2 sm:space-y-3">
        <p className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs sm:text-sm font-semibold text-muted-foreground">
          <span>{congressLabel} · Bills checked {formatDay(billsRetrievedAt)}</span>
          <span>Lobbying reports · {snapshot.periods[0].label} – {snapshot.periods.at(-1)?.label}</span>
        </p>
        <h1 className="font-heading text-[2rem] leading-[1.02] font-extrabold sm:text-[2.75rem]">AI bills in Congress</h1>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium text-primary">
          <Link href="/bills?kind=provisions" className="hover:underline">Bills with reviewed AI provisions →</Link>
          <Link href="/bills/catalog" className="hover:underline">Search the full legislative catalog →</Link>
        </div>
      </header>

      <Suspense fallback={<LoadingState label="Loading bills…" />}>
        <BillExplorer cycle={fec.cycle} rows={rows} stages={stages} names={names} />
      </Suspense>

      <p className="text-xs leading-5 text-muted-foreground">
        Standalone bills use the AI title screen. Reviewed AI provisions, resolutions and large legislative vehicles are listed separately.{" "}
        <a className="underline underline-offset-2" href="https://www.govinfo.gov/bulkdata/BILLSTATUS">GovInfo bill records</a>
      </p>
    </main>
  );
}

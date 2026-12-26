import Link from "next/link";
import { BillExplorer, type BillRow } from "@/components/bill-explorer";
import { PageHeading, Stat } from "@/components/ui-bits";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { bills, billsRetrievedAt, formatDay, legislatorById, migrations, partyLetter } from "@/lib/congress";
import { billClientCount } from "@/lib/filing-bills";

export const metadata = {
  title: "AI bills in Congress · Lobbied",
  description: "Every AI bill in the 119th Congress, where it stands, who lobbied on it, and where its text went.",
};

export default function BillsPage() {
  const carried = new Map<string, string[]>();
  for (const item of migrations) {
    if (item.companion) continue;
    carried.set(item.from, [...(carried.get(item.from) ?? []), item.toLabel]);
  }

  const rows: BillRow[] = bills
    .filter((bill) => !bill.vehicle)
    .map((bill) => {
      const sponsor = legislatorById(bill.sponsor);
      return {
        slug: bill.slug,
        label: bill.label,
        title: bill.title,
        stage: bill.stage,
        sponsor: sponsor ? `${sponsor.name} (${partyLetter(sponsor.party)}-${sponsor.state})` : (bill.sponsorName ?? ""),
        sponsorParty: sponsor?.party ?? null,
        latestDate: formatDay(bill.latestAction.date),
        latestText: bill.latestAction.text,
        clientCount: billClientCount(bill.slug),
        carriedInto: carried.get(bill.slug) ?? [],
      };
    });

  const moved = rows.filter((row) => row.stage !== "introduced").length;
  const law = rows.filter((row) => row.stage === "law").length;
  const vehicles = bills.filter((bill) => bill.vehicle);
  const intoVehicles = migrations.filter((item) => item.toVehicle && !item.companion);

  return (
    <main className="page-shell gap-6">
      <PageHeading eyebrow={`119th Congress · records retrieved ${formatDay(billsRetrievedAt)}`} title="AI bills in Congress">
        Follow bills that name AI or that the Library of Congress tags for AI and describe it in the title or summary.
        Counts show distinct clients whose lobbying filings name each bill.
      </PageHeading>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="AI bills" value={rows.length.toLocaleString()} note="House and Senate, all bill types" />
        <Stat label="Moved past introduction" value={moved} note="Reported, passed or enacted" />
        <Stat label="Became law" value={law} note="Standalone AI bills" />
        <Stat label="Carried into larger bills" value={intoVehicles.length} note="Text matched inside defense or budget bills" href="#carried" />
      </section>

      <BillExplorer rows={rows} />

      <Card id="carried">
        <CardHeader>
          <CardTitle>Where standalone bills ended up</CardTitle>
          <CardDescription>
            These passages also appear in defense or budget bills. A text match alone can’t show who proposed the change.{" "}
            <Link href="/provisions" className="text-primary hover:underline">Follow individual provisions</Link>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y divide-border text-sm">
            {intoVehicles.map((item) => (
              <li key={`${item.from}-${item.to}`} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-baseline sm:justify-between">
                <span>
                  <Link href={`/bills/${item.from}`} className="font-medium underline-offset-2 hover:underline">
                    {item.fromLabel}
                  </Link>{" "}
                  <span className="text-muted-foreground">{item.fromTitle}</span>
                </span>
                <span className="text-xs text-muted-foreground sm:text-right">
                  in{" "}
                  <Link href={`/bills/${item.to}`} className="underline underline-offset-2 hover:underline">
                    {item.toLabel}
                  </Link>{" "}
                  · {Math.round(item.share * 100)}% of its text
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Large bills tracked for AI provisions</CardTitle>
          <CardDescription>These carry many subjects. Only their AI provisions are followed here.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          {vehicles.map((bill) => (
            <Link key={bill.slug} href={`/bills/${bill.slug}`} className="py-1.5 text-primary hover:underline">
              {bill.label} · {bill.title}
            </Link>
          ))}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Bill status, sponsors and votes from{" "}
        <a className="underline underline-offset-2" href="https://www.govinfo.gov/bulkdata/BILLSTATUS/119">
          GovInfo BILLSTATUS
        </a>
        .
      </p>
    </main>
  );
}

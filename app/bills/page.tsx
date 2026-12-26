import Link from "next/link";
import { BillExplorer, type BillRow } from "@/components/bill-explorer";
import { PageHeading, Stat } from "@/components/ui-bits";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { bills, billsRetrievedAt, formatDay, legislatorById, migrations, partyLetter } from "@/lib/congress";
import { snapshot } from "@/lib/snapshot";

export const metadata = {
  title: "AI bills in Congress · Lobbied",
  description: "Every AI bill in the 119th Congress, where it stands, who lobbied on it, and where its text went.",
};

export default function BillsPage() {
  const lobbyists = new Map<string, number>();
  for (const company of snapshot.companies) {
    for (const slug of company.bills ?? []) lobbyists.set(slug, (lobbyists.get(slug) ?? 0) + 1);
  }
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
        lobbyists: lobbyists.get(bill.slug) ?? 0,
        carriedInto: carried.get(bill.slug) ?? [],
      };
    });

  const moved = rows.filter((row) => row.stage !== "introduced").length;
  const defaultCount = rows.filter((row) => row.lobbyists > 0 || row.stage !== "introduced").length;
  const law = rows.filter((row) => row.stage === "law").length;
  const vehicles = bills.filter((bill) => bill.vehicle);
  const intoVehicles = migrations.filter((item) => item.toVehicle && !item.companion);

  return (
    <main className="page-shell gap-6">
      <PageHeading eyebrow={`119th Congress · records retrieved ${formatDay(billsRetrievedAt)}`} title="AI bills in Congress">
        A bill is listed when its title names artificial intelligence or a closely related term, or when the
        Library of Congress tagged it &ldquo;Artificial intelligence&rdquo; and its title or summary discusses AI.
        Status, sponsors, amendments and votes come from GovInfo. Lobbying counts come from filings whose text
        names the bill.
      </PageHeading>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="AI bills" value={rows.length.toLocaleString()} note="House and Senate, all bill types" />
        <Stat label="Moved past introduction" value={moved} note="Reported, passed or enacted" />
        <Stat label="Became law" value={law} note="Standalone AI bills" />
        <Stat label="Carried into larger bills" value={intoVehicles.length} note="Text matched inside defense or budget bills" href="#carried" />
      </section>

      <p className="text-sm text-muted-foreground">
        The default list shows {defaultCount.toLocaleString()} bills named in lobbying filings or with meaningful legislative progress, out of {rows.length.toLocaleString()} AI bills. All bills is one click away.
      </p>
      <BillExplorer rows={rows} />

      <Card id="carried">
        <CardHeader>
          <CardTitle>Where standalone bills ended up</CardTitle>
          <CardDescription>
            Text from these bills appears, largely word for word, inside a defense authorization or budget bill.
            A match shows the language moved. It does not show who moved it.{" "}
            <Link href="/migration" className="underline underline-offset-2">
              See every match
            </Link>
            .
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y divide-border text-sm">
            {intoVehicles.slice(0, 14).map((item) => (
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
        <CardContent className="flex flex-wrap gap-2 text-sm">
          {vehicles.map((bill) => (
            <Link key={bill.slug} href={`/bills/${bill.slug}`} className="rounded-lg border border-border px-3 py-1.5 hover:border-foreground/30">
              {bill.label} · {bill.title}
            </Link>
          ))}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Source:{" "}
        <a className="underline underline-offset-2" href="https://www.govinfo.gov/bulkdata/BILLSTATUS/119">
          GovInfo BILLSTATUS
        </a>
        .
      </p>
    </main>
  );
}

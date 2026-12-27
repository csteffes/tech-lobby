import { billsRetrievedAt, formatDay, partyLetter, stageLabel } from "@/lib/congress";
import { fec } from "@/lib/fec";
import { billHeadlines } from "@/lib/feed";
import { homeBills, type HomeBill } from "@/lib/home-bills";
import { periodLabel, snapshot } from "@/lib/snapshot";
import { BillLists } from "./home-bill-lists";

function identity(bill: HomeBill) {
  return { label: bill.label, slug: bill.slug, title: billHeadlines[bill.slug] ?? bill.title,
    introduced: formatDay(bill.introduced) };
}

function recent(bill: HomeBill) {
  const { sponsorSlug, sponsorParty, sponsorState, sponsorName } = bill;
  // Campaign contributions concern the sponsor, even if no filing yet covers this bill.
  const pacs = bill.campaigns.flatMap(company => company.records.flatMap(record => {
    if (record.kind !== "PAC" || record.role !== "Sponsor · " + sponsorName || !record.campaignAmount) return [];
    return [{
      slug: company.slug, name: company.name, amount: record.campaignAmount, url: record.sources[0].url,
      latest: formatDay(record.latestGift),
      before: Boolean(record.latestGift && bill.introduced && record.latestGift < bill.introduced),
    }];
  })).sort((a, b) => b.amount - a.amount);
  return {
    ...identity(bill), sponsorName, sponsorSlug, sponsorParty,
    seat: [partyLetter(sponsorParty), sponsorState].filter(Boolean).join("-"),
    pending: bill.pending, stage: stageLabel(bill.stage), latest: formatDay(bill.latestAction.date),
    action: bill.latestAction.text, pacs,
    clients: bill.lobbying.map(c => c.name),
  };
}

function involvement(bill: HomeBill, group: "lobbying" | "nonprofits" | "endorsements") {
  // Load source records only when a reader selects a firm.
  return {
    ...identity(bill),
    firms: bill[group].map(({ slug, name, quarterCount, reportCount }) => ({ slug, name, quarterCount, reportCount })),
    reports: bill.reportCount,
  };
}

export type RecentBill = ReturnType<typeof recent>;
export type BillActivity = ReturnType<typeof involvement>;

export function HomeBills() {
  const ranked = homeBills("companies", Infinity);
  const byGroup = (group: "lobbying" | "nonprofits" | "endorsements") =>
    ranked.filter(b => b[group].length).sort((a, b) => b[group].length - a[group].length)
      .slice(0, 3).map(bill => involvement(bill, group));
  return <BillLists
    count={ranked.length} updated={formatDay(billsRetrievedAt)} cycle={fec.cycle}
    coverage={periodLabel(snapshot.latestPeriodId)}
    newest={homeBills("newest", 3).map(recent)} action={homeBills("action", 3).map(recent)}
    filed={homeBills("newest", Infinity).filter(b => b.companyCount).slice(0, 3).map(recent)}
    groups={{ lobbying: byGroup("lobbying"), nonprofits: byGroup("nonprofits"), endorsements: byGroup("endorsements") }}
  />;
}

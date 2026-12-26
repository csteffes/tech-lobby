import { billTies, extraNames, lobbyingRecord, tieGroup, type TechTie } from "@/lib/bill-ties";
import { bills, legislatorById, stageLabel, type Bill } from "@/lib/congress";
import { billClients } from "@/lib/filing-bills";
import { companyBySlug } from "@/lib/snapshot";

export type ConnectedBill = Pick<Bill, "slug" | "type" | "label" | "title" | "officialTitle" | "aliases" | "introduced"> & {
  sponsor: string;
  stage: string;
  group: ReturnType<typeof tieGroup>;
  records: TechTie["records"];
};

// Invert the full evidence, never the four logos or the current quarter's filings.
// A sponsor's campaign record can occur on many bills. Keep the original records
// intact and never add those dollar amounts across bills.
function buildIndex() {
  const index = new Map<string, ConnectedBill[]>();
  for (const bill of bills) {
    const clients = billClients(bill.slug);
    const ties = new Map(billTies(bill, clients).map(t => [t.slug, t]));
    // Companies outside the tech directory can still have their own filings.
    // These belong on their profiles without expanding the bill's Tech ties list.
    for (const [slug, filings] of clients) {
      if (!ties.has(slug) && companyBySlug(slug)?.orgType === "other") {
        ties.set(slug, { slug, records: [lobbyingRecord(bill, filings).record] });
      }
    }
    const { slug, type, label, title, officialTitle, aliases, introduced } = bill;
    const sponsor = legislatorById(bill.sponsor)?.name ?? bill.sponsorName ?? "";
    for (const tie of ties.values()) {
      const rows = index.get(tie.slug) ?? [];
      rows.push({
        slug, type, label, title, officialTitle, aliases, introduced, sponsor,
        stage: stageLabel(bill.stage), group: tieGroup(tie), records: tie.records,
      });
      index.set(tie.slug, rows);
    }
  }
  for (const rows of index.values()) {
    rows.sort((a, b) => a.group - b.group || (b.introduced ?? "").localeCompare(a.introduced ?? "") ||
      a.slug.localeCompare(b.slug, "en", { numeric: true }));
  }
  return index;
}

// The source snapshots are immutable for the lifetime of the server process.
const index = buildIndex();
export function companyBillTies(slug: string): ConnectedBill[] {
  return index.get(slug) ?? [];
}

// Only offer a bills-only page for a documented firm without a lobbying profile.
export const billOnlyFirms = new Map(Object.entries(extraNames).filter(([slug]) =>
  !companyBySlug(slug) && companyBillTies(slug).length > 0));

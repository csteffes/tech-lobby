import references from "@/data/firm-filing-bills.json";
import held from "@/data/held-bill-references.json";
import { billBySlug } from "@/lib/congress";
import type { Filing } from "@/lib/format";
import { snapshot } from "@/lib/snapshot";

// build_firm_bills.py checks bill numbers in both self-filed and outside-firm
// disclosures. The snapshot excerpt alone can omit a match later in the filing.
const byId: Record<string, string[]> = references;

const heldById: Record<string, Record<string, string>> = held;

export function quarterOf(date: string) {
  return date.slice(0, 4) + "-q" + Math.ceil(Number(date.slice(5, 7)) / 3);
}

function holdReason(filing: Filing, slug: string) {
  const bill = billBySlug(slug);
  if (!bill?.introduced || !filing.posted) return "Date unavailable";
  if (filing.posted.slice(0, 10) < bill.introduced) return "Posted before introduction";
  if (filing.periodId < quarterOf(bill.introduced)) return "Reporting period before introduction";
  return heldById[filing.uuid]?.[slug];
}

export function filingBillSlugs(filing: Filing): string[] {
  // The reconciled map is authoritative. An empty embedded array must
  // never hide a fresh full-text match or recover a superseded citation.
  const references = byId[filing.uuid] ?? [];
  return [...new Set(references)].filter((slug) => !holdReason(filing, slug));
}

export function heldBillReferences(filing: Filing) {
  const slugs = new Set([...Object.keys(heldById[filing.uuid] ?? {}), ...filing.bills ?? []]);
  return [...slugs].flatMap((slug) => {
    const reason = holdReason(filing, slug);
    return reason && billBySlug(slug) ? [{ slug, reason }] : [];
  });
}

export function billsByFilingGroup(filings: Filing[]) {
  const groups = new Map<string, Filing[]>();
  for (const filing of filings) {
    for (const slug of filingBillSlugs(filing)) {
      const group = groups.get(slug) ?? [];
      group.push(filing);
      groups.set(slug, group);
    }
  }
  return groups;
}

const byBill = billsByFilingGroup(snapshot.filings);

export function billClients(slug: string) {
  const clients = new Map<string, Filing[]>();
  for (const filing of byBill.get(slug) ?? []) {
    const group = clients.get(filing.companySlug) ?? [];
    group.push(filing);
    clients.set(filing.companySlug, group);
  }
  return clients;
}

export function billClientCount(slug: string): number {
  return new Set(byBill.get(slug)?.map((f) => f.companySlug)).size;
}

// Keep disputed citations available beside the original source, outside client counts.
const heldByBill = new Map<string, { filing: Filing; reason: string }[]>();
for (const filing of snapshot.filings) {
  for (const { slug, reason } of heldBillReferences(filing)) {
    const group = heldByBill.get(slug) ?? [];
    group.push({ filing, reason });
    heldByBill.set(slug, group);
  }
}
export function heldFilingsForBill(slug: string) {
  return heldByBill.get(slug) ?? [];
}

import references from "@/data/firm-filing-bills.json";
import type { Filing } from "@/lib/format";
import { snapshot } from "@/lib/snapshot";

// build_firm_bills.py checks bill numbers in both self-filed and outside-firm
// disclosures. The snapshot excerpt alone can omit a match later in the filing.
const byId: Record<string, string[]> = references;

export function filingBillSlugs(filing: Filing): string[] {
  return filing.bills ?? byId[filing.uuid] ?? [];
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

import { billTies, extraNames, tieGroup } from "@/lib/bill-ties";
import { formatDay, legislatorById, type Bill } from "@/lib/congress";
import { companyBySlug } from "@/lib/snapshot";

// A member's role on a bill is independent of the people named in its evidence.
// Keep every original record, including references to other sponsors and co-leads.
export function memberBillTies(memberId: string, measures: Bill[]) {
  const seen = new Set<string>();
  return measures.flatMap(bill => {
    const { slug, type, label, title, officialTitle, aliases, vehicle } = bill;
    if ((type !== "hr" && type !== "s") || seen.has(slug)) return [];
    const sponsored = bill.sponsor === memberId;
    const joined = bill.cosponsors.find(c => c.id === memberId);
    if (!sponsored && !joined) return [];
    seen.add(slug);
    const date = sponsored ? bill.introduced : joined?.date;
    return [{
      slug, label, title, officialTitle, aliases, vehicle,
      sponsor: legislatorById(bill.sponsor)?.name ?? bill.sponsorName ?? "",
      sponsored, date: date ?? "", day: formatDay(date),
      roleUrl: sponsored ? bill.url : bill.url + "/cosponsors",
      firms: billTies(bill).map(tie => ({
        ...tie,
        name: companyBySlug(tie.slug)?.name ?? extraNames[tie.slug],
        group: tieGroup(tie),
      })),
    }];
  });
}

export type MemberBill = ReturnType<typeof memberBillTies>[number];

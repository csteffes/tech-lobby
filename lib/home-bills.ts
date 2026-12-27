import { billTies, extraNames, type TechTie } from "@/lib/bill-ties";
import { bills, legislatorById, STAGE_ORDER, type Bill } from "@/lib/congress";
import { isStandaloneBill } from "@/lib/dashboard";
import { billClients, quarterOf } from "@/lib/filing-bills";
import { companiesInScope, snapshot } from "@/lib/snapshot";

export type HomeBillSort = "newest" | "action" | "companies";
export type HomeBillTie = TechTie & { name: string; quarterCount: number; reportCount: number };
export type HomeBill = ReturnType<typeof summarizeBill>;

const names = new Map(companiesInScope("tech-company").map(c => [c.slug, c.name]));
const byName = (a: HomeBillTie, b: HomeBillTie) => a.name.localeCompare(b.name);
const byActivity = (a: { quarterCount: number; reportCount: number }, b: typeof a) =>
  b.quarterCount - a.quarterCount || b.reportCount - a.reportCount;

function summarizeBill(bill: Bill) {
  const { slug, label, title, stage, url, introduced, latestAction } = bill;
  const sponsor = legislatorById(bill.sponsor);
  const clients = billClients(slug);
  const quarters = new Set<string>();
  const reports = new Set<string>();
  const lobbying: HomeBillTie[] = [];
  const endorsements: HomeBillTie[] = [];
  const nonprofits: HomeBillTie[] = [];
  const campaigns: HomeBillTie[] = [];

  // A firm can appear in several sections. Each gets only its own evidence.
  // Neither a contribution nor a position on related legislation is an endorsement.
  for (const tie of billTies(bill, clients)) {
    const name = names.get(tie.slug) ?? extraNames[tie.slug];
    const firm = { slug: tie.slug, name, quarterCount: 0, reportCount: 0 };
    const direct = tie.records.filter(r => r.kind === "Lobbying");
    if (direct.length) {
      const filings = clients.get(tie.slug)!;
      for (const filing of filings) {
        quarters.add(filing.periodId);
        reports.add(filing.uuid);
      }
      lobbying.push({
        ...firm, records: direct,
        quarterCount: new Set(filings.map(f => f.periodId)).size,
        reportCount: new Set(filings.map(f => f.uuid)).size,
      });
    }
    const support = tie.records.filter(r => r.kind === "Endorsement");
    if (support.length) endorsements.push({ ...firm, records: support });
    const groups = tie.records.filter(r => r.kind === "Nonprofit");
    if (groups.length) nonprofits.push({ ...firm, records: groups });
    const gifts = tie.records.filter(r => r.kind === "PAC" || r.kind === "Executive" || r.kind === "Employees");
    if (gifts.length) campaigns.push({ ...firm, records: gifts });
  }
  return {
    slug, label, title, stage, url, introduced, latestAction,
    sponsorName: sponsor?.name ?? bill.sponsorName,
    sponsorSlug: sponsor?.slug ?? null,
    sponsorParty: sponsor?.party ?? null,
    sponsorState: sponsor?.state ?? null,
    pending: Boolean(introduced && quarterOf(introduced) > snapshot.latestPeriodId),
    companyCount: lobbying.length, reportCount: reports.size, quarterCount: quarters.size,
    lobbying: lobbying.sort((a, b) => byActivity(a, b) || byName(a, b)),
    endorsements: endorsements.sort(byName),
    nonprofits: nonprofits.sort(byName),
    campaigns: campaigns.sort(byName),
  };
}

// Reuse the server's immutable snapshot across sorts and individual lookups.
// Stable sorts keep introduction order as the final tiebreaker.
const newest = bills.filter(isStandaloneBill).map(summarizeBill).sort((a, b) =>
  (b.introduced ?? "").localeCompare(a.introduced ?? "") || a.slug.localeCompare(b.slug, "en", { numeric: true }));
const bySlug = new Map(newest.map(b => [b.slug, b]));
const rankings = {
  newest,
  action: newest.toSorted((a, b) =>
    (b.latestAction.date ?? "").localeCompare(a.latestAction.date ?? "") ||
    STAGE_ORDER.indexOf(a.stage) - STAGE_ORDER.indexOf(b.stage)),
  companies: newest.toSorted((a, b) => b.companyCount - a.companyCount || byActivity(a, b)),
};

export function homeBills(sort: HomeBillSort = "newest", limit = 6) {
  return rankings[sort].slice(0, Math.max(0, limit));
}

export function homeBill(slug: string) {
  return bySlug.get(slug);
}

import records from "@/data/nonprofit-gifts.json";
import type { Source } from "@/lib/evidence";

type GiftAmount =
  | { amountKind: "exact"; amount: number; minimum: null; maximum: null }
  | { amountKind: "lower-bound"; amount: null; minimum: number; maximum: null }
  | { amountKind: "range"; amount: null; minimum: number; maximum: number }
  | { amountKind: "unknown"; amount: null; minimum: null; maximum: null };

export type NonprofitGift = GiftAmount & {
  id: string;
  nonprofit: string;
  donor: string;
  donorType: "company" | "foundation" | "founder" | "executive" | "employees" | "network" | "other";
  // A company can be associated with a donor without being the grantmaker.
  companySlug: string | null;
  connection: "direct" | "indirect";
  role: string | null;
  status: "announced" | "committed" | "received" | "listed" | "paid";
  // Preserve the reported precision of the event, including announcements.
  date: string | null;
  // Some lists cover two years without assigning the commitment to either.
  periodLabel?: string;
  purpose: string | null;
  note: string;
  sources: Source[];
};

const sourceIndex: Record<string, Source> = records.sources;

// Each record starts with the disclosure. Further sources document roles
// and restrictions, and never create additional amounts.
function resolveSources(ids: string[]) {
  return ids.map((id) => {
    const source = sourceIndex[id];
    if (!source) throw new Error(`Missing nonprofit funding source ${id}`);
    return source;
  });
}

export const giftsReviewedAt = records.reviewedAt;
export const employeeGivingCoverage = {
  summary: records.employeeGivingCoverage.summary,
  sources: resolveSources(records.employeeGivingCoverage.sources),
};

export const nonprofitGifts = records.gifts.map((gift) => ({
  ...gift,
  sources: resolveSources(gift.sources),
})) as NonprofitGift[];

export function giftsForNonprofit(slug: string) {
  return nonprofitGifts.filter((gift) => gift.nonprofit === slug);
}

export function giftsForCompany(slug: string) {
  return nonprofitGifts.filter((gift) => gift.companySlug === slug);
}

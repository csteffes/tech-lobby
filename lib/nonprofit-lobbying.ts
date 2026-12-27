import { firmDisplayName } from "@/lib/firm-name";
import records from "@/data/nonprofit-lobbying.json";
import { firmSlug, isOutsideFirmFiling } from "@/lib/firms";
import { snapshot } from "@/lib/snapshot";

export type NonprofitActivity = {
  code: string;
  issue: string;
  description: string;
  ai: boolean;
  /** Excerpt only when the issue also contains separate, unrelated paragraphs. */
  aiDescription: string | null;
  billSlugs: string[];
  entities: string[];
  lobbyists: string[];
  /** Named lawmakers or their offices. A chamber alone never creates a link. */
  memberIds: string[];
  aiMemberIds: string[];
};

export type NonprofitFiling = {
  slug: string;
  uuid: string;
  documentUrl: string;
  periodId: string;
  posted: string;
  clientId: number;
  clientName: string;
  registrantId: number;
  registrantName: string;
  registrantLabel: string;
  amended: boolean;
  terminationDate: string | null;
  superseded: string[];
  noActivity: boolean;
  ai: boolean;
  amount: number | null;
  amountKind: "expenses" | "income";
  amountNote: string | null;
  activities: NonprofitActivity[];
  firmSlug: string | null;
  firmPeriod: string | null;
};

// The existing firms directory only covers AI matches. A firm may have a
// profile without the particular LD-2, e.g. BG Advocacy's registration.
const outside = snapshot.filings.filter(isOutsideFirmFiling);
const firms = new Set(outside.map((f) => f.registrantName.trim()));
const indexedReports = new Set(outside.map((f) => f.uuid));
const filings: NonprofitFiling[] = records.filings.map((row) => {
  const name = row.registrantName.trim();
  const firm = row.amountKind === "income" && firms.has(name) ? firmSlug(name) : null;
  return {
    ...row,
    amountKind: row.amountKind as NonprofitFiling["amountKind"],
    registrantLabel: row.amountKind === "income" ? firmDisplayName(name) : name,
    firmSlug: firm,
    firmPeriod: firm && indexedReports.has(row.uuid) ? row.periodId : null,
  };
});

export function nonprofitLobbyingFor(slug: string) {
  return filings.filter((r) => r.slug === slug);
}

export function nonprofitLobbyingForFirm(slug: string) {
  return filings.filter((r) => r.firmSlug === slug);
}

export function nonprofitLobbyingForMember(bioguide: string) {
  return filings.filter((r) => r.activities.some((a) => a.memberIds.includes(bioguide)));
}

type Coverage = {
  searchedYears: number[];
  searchUrls: string[];
  gaps: string[];
};

const coverage = new Map<string, Coverage>(Object.entries(records.coverage));

export function nonprofitLobbyingCoverage(slug: string) {
  const { checkedAt, throughPeriod, partialPeriod } = records;
  const reviewed = coverage.get(slug);
  return {
    checkedAt, throughPeriod, partialPeriod,
    searchedYears: reviewed?.searchedYears ?? [],
    searchUrls: reviewed?.searchUrls ?? [],
    gaps: reviewed?.gaps ?? ["No federal lobbying search recorded for this organization."],
  };
}

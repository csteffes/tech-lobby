import { reviewedSuperPacReceipts } from "@/lib/nonprofit-election-receipts";
import fecJson from "@/data/fec.json";
import entitiesJson from "@/data/entities.json";
import executivesJson from "@/data/executives.json";

export type SuperPac = {
  committeeId: string;
  slug: string;
  name: string;
  url: string;
  itemizedIndependentExpenditures: number;
  receipts?: number;
  disbursements?: number | null;
  independentExpenditures?: number;
  cashOnHand?: number | null;
  through?: string | null;
};
export type IndependentExpenditure = {
  committeeId: string;
  committee: string;
  candidateId: string | null;
  candidate: string;
  party: string;
  state: string;
  district: string;
  office: string;
  side: "support" | "oppose";
  amount: number;
  count: number;
  first: string | null;
  last: string | null;
  sourceUrl: string;
  topFilingUrl: string;
};
export type SuperPacReceipt = {
  committeeId: string;
  committee: string;
  contributor: string;
  contributorId?: string | null;
  kind: "individual" | "organization" | "committee" | "tracked-committee";
  fromEntity?: string | null;
  employer: string | null;
  amount: number;
  count: number;
  last: string | null;
  sourceUrl: string;
};
export type PacGift = {
  committeeId: string;
  entity: string;
  candidateId: string;
  candidate: string;
  party: string;
  state: string;
  district: string;
  office: string;
  amount: number;
  count: number;
  last: string | null;
  sourceUrl: string;
};
export type OrgGift = {
  entity: string;
  contributor: string;
  committeeId: string;
  committeeName: string;
  committeeType: string | null;
  tracked?: boolean;
  amount: number;
  date: string | null;
  sourceUrl: string;
};
export type ExecutiveGift = {
  person: string;
  committeeId: string;
  committeeName: string;
  committeeType: string | null;
  candidateId: string | null;
  reportedEmployer: string;
  amount: number;
  date: string | null;
  sourceUrl: string;
};
export type EmployerReceipt = {
  entity: string;
  candidateId: string;
  committeeId: string;
  committeeName: string;
  employers: string[];
  amount: number;
  count: number;
  last: string;
};
export type EmployeeGifts = {
  amount: number;
  count: number;
  toSuperPacs: number;
  toCandidates: number;
  toPartyOther: number;
  toOwnPac: number;
  namedExecutives?: number;
};
export type Entity = {
  slug: string;
  profileSlug?: string;
  name: string;
  type: string;
  lda: string[];
  match: string | null;
  fec: string[];
  ld203: boolean;
  logo?: string;
};
export type Executive = { slug: string; name: string; org: string; note?: string };

type FecData = {
  retrievedAt: string;
  cycle: number;
  source: string;
  superPacs: SuperPac[];
  companyPacSummaries: { committeeId: string; entity: string; name: string; url: string; receipts?: number; disbursements?: number | null; through?: string | null }[];
  independentExpenditures: IndependentExpenditure[];
  superPacReceipts: SuperPacReceipt[];
  companyPacGifts: PacGift[];
  orgGifts: OrgGift[];
  executiveGifts: ExecutiveGift[];
  employeeGifts: Record<string, EmployeeGifts>;
  employerCampaigns: EmployerReceipt[];
};

export function employerName(value: string | null) {
  return value?.replace(/\bOpenai\b/gi, "OpenAI").replace(/\bPbc\b/gi, "PBC")
    .replace(/\bSv Angel\b/gi, "SV Angel").replace(/Deepmind/gi, "DeepMind")
    .replace(/^Iheartmedia$/i, "iHeartMedia").replace(/^Clear-Eyed Ai$/i, "Clear-Eyed AI")
    .replace(/^University Of California$/i, "University of California") ?? null;
}

const raw = fecJson as unknown as FecData;
export const fec: FecData = { ...raw, superPacReceipts: reviewedSuperPacReceipts(raw.superPacReceipts) };
export const entities = entitiesJson as unknown as Entity[];
export const executives = (executivesJson as (Executive & { match: string; employerMatch: string })[]).map(
  ({ slug, name, org, note }) => ({ slug, name, org, note }),
);

const entityIndex = new Map(entities.map((entity) => [entity.slug, entity]));

export function entityBySlug(slug: string): Entity | undefined {
  return entityIndex.get(slug);
}

export function entityName(slug: string): string {
  return entityIndex.get(slug)?.name ?? ({ greylock: "Greylock", "sv-angel": "SV Angel" } as Record<string, string>)[slug] ?? slug;
}

export function superPacBySlug(slug: string): SuperPac | undefined {
  return fec.superPacs.find((pac) => pac.slug === slug);
}

export function pacGiftsForCandidate(candidateId: string): PacGift[] {
  return fec.companyPacGifts.filter((gift) => gift.candidateId === candidateId);
}

export function independentForCandidate(candidateId: string): IndependentExpenditure[] {
  return fec.independentExpenditures.filter((item) => item.candidateId === candidateId);
}

export function seatLabel(item: { state: string; district: string; office: string }): string {
  if (item.office === "S") return `${item.state} Senate`;
  if (item.office === "P") return "President";
  return `${item.state}-${item.district.replace(/^0/, "")}`;
}

/** Network totals count each dollar once: transfers between tracked committees are left out. */
export function networkTotals() {
  const support = fec.independentExpenditures.filter((i) => i.side === "support").reduce((s, i) => s + i.amount, 0);
  const oppose = fec.independentExpenditures.filter((i) => i.side === "oppose").reduce((s, i) => s + i.amount, 0);
  const reported = fec.superPacs.reduce((s, p) => s + (p.independentExpenditures ?? 0), 0);
  const outside = fec.superPacReceipts.filter((r) => r.kind !== "tracked-committee").reduce((s, r) => s + r.amount, 0);
  const transfers = fec.superPacReceipts.filter((r) => r.kind === "tracked-committee").reduce((s, r) => s + r.amount, 0);
  const dollars = (value: number) => Math.round(value * 100) / 100;
  return {
    support: dollars(support), oppose: dollars(oppose), transfers: dollars(transfers),
    itemized: dollars(support + oppose), reported: dollars(reported), outsideReceipts: dollars(outside),
  };
}

import sourceStatus from "@/data/congress-sources.json";
import billsJson from "@/data/bills.json";
import legislatorsJson from "@/data/legislators.json";
import migrationsJson from "@/data/migrations.json";
import versionsJson from "@/data/versions.json";
import votesJson from "@/data/votes.json";
import registerJson from "@/data/federal-register.json";

export type BillAction = { date: string; text: string };
export type BillVoteRef = { url: string; chamber: string; roll: string; date: string; question: string };
export type Amendment = {
  number: string;
  purpose: string;
  sponsor: string | null;
  sponsorName: string | null;
  submitted: string;
  latest: string;
  latestDate: string | null;
  votes: { url: string; chamber: string; roll: string; date: string }[];
};
export type Bill = {
  congress: number;
  scope: "core" | "context" | "provision";
  provisionUrl: string | null;
  slug: string;
  type: string;
  number: string;
  label: string;
  title: string;
  officialTitle: string;
  aliases?: string[];
  inclusionReason?: string;
  introduced: string | null;
  sponsor: string | null;
  sponsorName: string | null;
  cosponsors: { id: string; date: string; original: boolean }[];
  committees: string[];
  policyArea: string | null;
  subjects: string[];
  summary: string;
  summaryExcerpt?: boolean;
  actions: BillAction[];
  votes: BillVoteRef[];
  amendments: Amendment[];
  versions: { type: string; date: string | null; url: string | null }[];
  related: { slug: string; title: string; relation: string | null }[];
  stage: string;
  latestAction: { date: string | null; text: string };
  url: string;
  vehicle: boolean;
};
export type Vote = {
  key: string;
  congress: number;
  session: number;
  kind: "passage" | "amendment" | "procedure";
  id: string;
  bill: string;
  amendment: string | null;
  purpose: string | null;
  chamber: string;
  roll: string;
  date: string;
  question: string;
  subject: string;
  result: string;
  yes: number;
  no: number;
  url: string;
  members: Record<string, string>;
};
export type Legislator = {
  id: string;
  slug: string;
  name: string;
  last: string;
  lis: string | null;
  fec: string[];
  party: string | null;
  state: string;
  district: number | null;
  chamber: string;
  since: string;
  termEnd: string;
  current: boolean;
  committees: { name: string; title: string | null; url: string | null }[];
  url: string;
};
export type TextSection = { from: string; to: string; toTrail: string[]; share: number; fromText: string; toText: string; size: number };
export type Migration = {
  chronology: "source-earlier" | "target-earlier" | "same-day" | "unknown";
  fromDate: string | null;
  toDate: string | null;
  from: string;
  fromVersion: string;
  to: string;
  toVersion: string;
  share: number;
  matchedRuns: number;
  totalRuns: number;
  sections: TextSection[];
  fromLabel: string;
  fromTitle: string;
  fromIntroduced: string | null;
  toLabel: string;
  toTitle: string;
  toIntroduced: string | null;
  toStage: string;
  toVehicle: boolean;
  carriedIn: { code: string; name: string; url: string }[];
  absentFrom: { code: string; name: string; url: string }[];
  fromUrl: string;
  toUrl: string;
  companion: boolean;
};
export type VersionStep = {
  from: string;
  fromName: string;
  fromUrl: string;
  to: string;
  toName: string;
  toUrl: string;
  sections: { kind: "added" | "changed" | "removed"; section: string; before: string | null; after: string | null }[];
  more: number;
};
export type RegisterDoc = {
  id: string;
  title: string;
  type: string;
  date: string;
  url: string;
  agencies: string[];
  abstract: string;
  commentsClose: string | null;
  docket: string | null;
  docketIds: string[];
  rins: string[];
  event: string;
  officialUrl: string | null;
  effectiveOn: string | null;
  deadlineTime: string | null;
  deadlineNeedsReview: boolean;
  relatedDeadlineNotice?: string;
};

const billData = billsJson as unknown as { retrievedAt: string; congress: number; congresses: number[]; bills: Bill[] };
export const congresses = billData.congresses;
export const congressLabel = congresses.length === 1
  ? `${congresses[0]}th Congress`
  : `${congresses[0]}th–${congresses.at(-1)}th Congresses`;
export const registerRetrievedAt = sourceStatus.register.checkedAt;
export const rosterRetrievedAt = sourceStatus.roster.checkedAt;
export const billsRetrievedAt = billData.retrievedAt;
export const bills = billData.bills;
export const votes = votesJson as unknown as Vote[];
// The FEC's 2026 candidate master links both IDs to Friends of Alexandria
// Ocasio-Cortez (C00639591). The congressional roster lists only the House ID.
// https://www.fec.gov/files/bulk-downloads/2026/cn26.zip
export const legislators = (legislatorsJson as unknown as Legislator[]).map((member) =>
  member.id === "O000172" && member.fec.includes("H8NY15148") && !member.fec.includes("S8NY00413")
    ? { ...member, fec: [...member.fec, "S8NY00413"] }
    : member);
export const migrations = migrationsJson as unknown as Migration[];
export const versions = versionsJson as unknown as Record<string, VersionStep[]>;
export const registerDocs = registerJson as unknown as RegisterDoc[];

const billIndex = new Map(bills.map((bill) => [bill.slug, bill]));
const legislatorIndex = new Map(legislators.map((person) => [person.id, person]));
const legislatorSlugs = new Map(legislators.map((person) => [person.slug, person]));

export function billBySlug(slug: string): Bill | undefined {
  return billIndex.get(slug);
}

export function billLabel(slug: string): string {
  return billIndex.get(slug)?.label ?? slug.toUpperCase();
}

export function legislatorById(id: string | null | undefined): Legislator | undefined {
  return id ? legislatorIndex.get(id) : undefined;
}

export function legislatorBySlug(slug: string): Legislator | undefined {
  return legislatorSlugs.get(slug);
}

export function votesForBill(slug: string): Vote[] {
  return votes.filter((vote) => vote.bill === slug);
}

export function votesForMember(id: string): { vote: Vote; position: string }[] {
  return votes
    .filter((vote) => vote.members[id])
    .map((vote) => ({ vote, position: vote.members[id] }))
    .sort((a, b) => b.vote.date.localeCompare(a.vote.date));
}

export function billsSponsoredBy(id: string): Bill[] {
  return bills.filter((bill) => bill.sponsor === id);
}

export function billsCosponsoredBy(id: string): Bill[] {
  return bills.filter((bill) => bill.cosponsors.some((c) => c.id === id));
}

export function migrationsFrom(slug: string): Migration[] {
  return migrations.filter((item) => item.from === slug);
}

export function migrationsInto(slug: string): Migration[] {
  return migrations.filter((item) => item.to === slug);
}

export const STAGE_LABEL: Record<string, string> = {
  introduced: "Introduced",
  reported: "Out of committee",
  "passed-house": "Passed House",
  "passed-senate": "Passed Senate",
  "passed-both": "Passed both chambers",
  "to-president": "Sent to the President",
  vetoed: "Vetoed",
  law: "Became law",
};

export const STAGE_ORDER = ["law", "vetoed", "to-president", "passed-both", "passed-senate", "passed-house", "reported", "introduced"];

export function stageLabel(stage: string): string {
  return STAGE_LABEL[stage] ?? stage;
}

export function partyLetter(party: string | null | undefined): string {
  if (!party) return "";
  if (party.startsWith("Democrat")) return "D";
  if (party.startsWith("Republican")) return "R";
  return "I";
}

export function seatLabel(person: Legislator): string {
  const party = partyLetter(person.party);
  if (person.chamber === "Senate") return `${party}-${person.state}, Senate`;
  return `${party}-${person.state}${person.district ? "-" + person.district : " at-large"}, House`;
}

export function formatDay(iso: string | null | undefined): string {
  if (!iso) return "";
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  if (!year) return iso;
  const date = new Date(Date.UTC(year, (month || 1) - 1, day || 1));
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: day ? "short" : undefined,
    day: day ? "numeric" : undefined,
    timeZone: "UTC",
  });
}

// Preserve public links after removing unrelated "generative" substring matches.
const excludedMeasures = new Set(["hres1117", "hr7779", "hr7635", "hr6852", "hr4296", "hr3729", "hr3166", "hr2085"]);
export function excludedMeasure(slug: string) {
  if (!excludedMeasures.has(slug)) return null;
  const resolution = slug.startsWith("hres");
  const number = slug.replace(/^\D+/, "");
  return {
    label: (resolution ? "H.Res. " : "H.R. ") + number,
    url: `https://www.congress.gov/bill/119th-congress/${resolution ? "house-resolution" : "house-bill"}/${number}`,
  };
}

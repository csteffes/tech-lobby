import { nonprofitForEntity, nonprofitHref } from "@/lib/nonprofits";
import evidenceJson from "@/data/evidence.json";
import issuesJson from "@/data/issues.json";
import { entities, entityBySlug } from "@/lib/fec";
import { companyBySlug } from "@/lib/snapshot";

export type Source = { url: string; title: string; publisher?: string; date?: string | null; kind?: string };
export type EvidenceEntity = { slug: string; name: string; type: string; summary?: string; role?: string; sources: Source[] };
export type Position = {
  entity: string;
  issue: string;
  /** Reviewed proposals within a broad policy issue have separate histories. */
  proposal?: string;
  label?: string;
  sourceType?: string;
  stance: "support" | "oppose" | "conditional" | "mixed" | "no-position";
  date: string;
  summary: string;
  quote: string | null;
  speaker: string | null;
  target: string | null;
  confidence: string;
  sources: Source[];
};
export type Objective = {
  id: string;
  entity: string;
  issue: string;
  request: string;
  date: string;
  vehicle: string;
  recipients: string[];
  supporters: string[];
  opponents: string[];
  requestQuote: string | null;
  originalText: string | null;
  finalText: string | null;
  amendments: { date: string; text: string }[];
  textOutcome: "adopted" | "partial" | "rejected" | "withdrawn" | "pending" | "unknown";
  textSubject?: string;
  stageSubject?: string;
  stage: string;
  outcomeSummary: string;
  causation: string;
  confidence: string;
  sources: Source[];
};
export type Passage = { label: string; date: string; text: string | null; source: Source };
export type Comparison = {
  id: string;
  title: string;
  issue: string;
  entity: string;
  left: Passage;
  right: Passage;
  before?: Passage;
  change: string;
  authorship: "documented" | "not-documented";
  authorshipNote: string;
  note: string;
  confidence: string;
};
export type Relationship = {
  from: string;
  to: string;
  kind: string;
  amount: number | null;
  date: string | null;
  endDate: string | null;
  summary: string;
  confidence: string;
  sources: Source[];
};
export type Disagreement = { entity: string; organization: string; issue: string; date: string; summary: string; confidence: string; sources: Source[] };
export type TimelineEvent = { date: string; kind: string; text: string; quote: string | null; confidence: string; sources: Source[] };
export type Timeline = { id: string; title: string; subject: string; subjectType: string; issue: string; shift: string | null; events: TimelineEvent[] };
export type ProvisionStep = { date: string; vehicle: string; jurisdiction: string; kind: string; text: string; excerpt: string | null; confidence: string; sources: Source[] };
export type Provision = { id: string; name: string; issue: string; summary: string; status: string; steps: ProvisionStep[]; supporters: string[]; opponents: string[] };
export type Burden = {
  id: string;
  bill: string;
  jurisdiction: string;
  status: string;
  date: string;
  purpose: string;
  covered: string;
  exempt: string;
  thresholds: { type: string; value: string; quote: string | null }[];
  requirements: { text: string; quote: string | null }[];
  penalties: string;
  costEstimate: string | null;
  effects: { startups: string; openSource: string; frontierLabs: string; incumbents: string };
  caseFor: string[];
  caseAgainst: string[];
  supporters: { name: string; provision: string; source: Source }[];
  opponents: { name: string; provision: string; source: Source }[];
  confidence: string;
  sources: Source[];
};
export type Move = {
  person: string;
  direction: "government-to-industry" | "industry-to-government";
  governmentRole: string;
  governmentOrg: string;
  governmentDates: string;
  responsibility: string;
  privateRole: string;
  privateOrg: string;
  privateDates: string;
  issues: string[];
  clients: string[];
  confidence: string;
  sources: Source[];
};
export type EvidenceEvent = {
  id: string;
  date: string;
  title: string;
  summary: string;
  why: string;
  entities: string[];
  issue: string | null;
  legislation: string | null;
  amount: number | null;
  confidence: string;
  sources: Source[];
};
export type Issue = { slug: string; name: string; proposition: string; support: string; oppose: string };

type Evidence = {
  meta: { files: string[]; quotesChecked: boolean; counts: Record<string, number>; rejected: number };
  entities: EvidenceEntity[];
  positions: Position[];
  latestPositions: Position[];
  objectives: Objective[];
  comparisons: Comparison[];
  relationships: Relationship[];
  disagreements: Disagreement[];
  timelines: Timeline[];
  provisions: Provision[];
  burdens: Burden[];
  moves: Move[];
  events: EvidenceEvent[];
};

export const evidence = evidenceJson as unknown as Evidence;
export const issues = issuesJson as Issue[];

const issueIndex = new Map(issues.map((issue) => [issue.slug, issue]));
const evidenceEntityIndex = new Map(evidence.entities.map((entity) => [entity.slug, entity]));

export function issueBySlug(slug: string | null | undefined): Issue | undefined {
  return slug ? issueIndex.get(slug) : undefined;
}

export function issueName(slug: string | null | undefined): string {
  return issueBySlug(slug)?.name ?? slug ?? "";
}

/** Display name for any slug used in the evidence files. */
export function orgName(slug: string): string {
  // The FEC registry uses "cais" for the separate Action Fund. The research
  // organization has its own evidence and should never inherit that PAC label.
  if (slug === "cais") return evidenceEntityIndex.get(slug)?.name ?? "Center for AI Safety";
  return companyBySlug(slug)?.name ?? entityBySlug(slug)?.name ?? evidenceEntityIndex.get(slug)?.name ?? slug;
}

/** Evidence entity slugs that differ from the lobbying-profile slug. */
const ENTITY_COMPANY: Record<string, string> = {
  ari: "americans-for-responsible-innovation",
  "cais-action-fund": "center-for-ai-safety-action-fund",
  ...Object.fromEntries(entities.filter((e) => e.profileSlug).map((e) => [e.slug, e.profileSlug!])),
  iti: "information-technology-industry-council-iti",
  sia: "semiconductor-industry-association-sia",
  palantir: "palantir-technologies",
};

export function companySlugForEntity(entity: string): string | null {
  if (companyBySlug(entity)) return entity;
  const mapped = ENTITY_COMPANY[entity];
  return mapped && companyBySlug(mapped) ? mapped : null;
}

export function isOrganization(entity: string, slug: string): boolean {
  return (ENTITY_COMPANY[entity] ?? entity) === (ENTITY_COMPANY[slug] ?? slug);
}

export function objectivesFor(slug: string): Objective[] {
  return evidence.objectives.filter((o) => isOrganization(o.entity, slug))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Profile link when the site has a page for this slug. */
export function orgHref(slug: string): string | null {
  const company = companySlugForEntity(slug);
  if (company) return `/companies/${company}`;
  const nonprofit = nonprofitForEntity(slug);
  if (nonprofit) return nonprofitHref(nonprofit.slug);
  if (entityBySlug(slug)?.type === "super-pac") return `/money/${slug}`;
  return null;
}

export function stanceLabel(stance: Position["stance"]): string {
  return { support: "Supports", oppose: "Opposes", conditional: "Conditional", mixed: "Mixed", "no-position": "No stated position" }[stance];
}

/** The veto message for a bill can be filed with its broader legislative history. */
export function latestPolicySource(request: Objective): Source | undefined {
  if (request.stage === "vetoed") {
    const veto = evidence.burdens.find((bill) => bill.bill === request.vehicle)
      ?.sources.find((s) => /veto message/i.test(s.title));
    if (veto) return veto;
  }
  return request.sources.slice(1)
    .filter((source) => source.date && source.date !== "unknown")
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))[0];
}

export function outcomeLabel(outcome: Objective["textOutcome"]): string {
  return { adopted: "Adopted in the text", partial: "Partly adopted", rejected: "Not adopted", withdrawn: "Withdrawn", pending: "Pending", unknown: "Unknown" }[outcome];
}

export function stageLabel(stage: string): string {
  const labels: Record<string, string> = {
    draft: "Draft",
    introduced: "Introduced",
    committee: "In committee",
    "passed-chamber": "Passed one chamber",
    "passed-legislature": "Passed the legislature",
    vetoed: "Vetoed",
    law: "Became law",
    implemented: "Implemented",
    none: "No legislative vehicle",
  };
  return labels[stage] ?? stage;
}

export function kindLabel(kind: string): string {
  const labels: Record<string, string> = {
    funding: "Funding",
    membership: "Membership",
    "former-membership": "Former membership",
    employment: "Employment",
    "former-employment": "Former employment",
    board: "Board seat",
    endorsement: "Endorsement",
    lobbying: "Lobbying",
    "campaign-spending": "Campaign spending",
    affiliation: "Affiliation",
    ownership: "Ownership",
  };
  return labels[kind] ?? kind;
}

export function positionsFor(entity: string): Position[] {
  return evidence.positions.filter((p) => isOrganization(p.entity, entity)).sort((a, b) => b.date.localeCompare(a.date));
}

export function relationshipsFor(slug: string): Relationship[] {
  return evidence.relationships.filter((r) => isOrganization(r.from, slug) || isOrganization(r.to, slug));
}

/** Organizations that have at least one documented position, most documented first. */
export function positionedOrgs(): { slug: string; name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const p of evidence.latestPositions) counts.set(p.entity, (counts.get(p.entity) ?? 0) + 1);
  return [...counts.entries()]
    .map(([slug, count]) => ({
      slug,
      name: orgName(slug),
      count,
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

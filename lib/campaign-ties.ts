import { legislators, type Legislator } from "@/lib/congress";
import { compareCompanyPriority, priorityCompanySlugs } from "@/lib/company-priority";
import { entities, entityBySlug, executives, fec, seatLabel as raceLabel, type Entity } from "@/lib/fec";

type Contribution = {
  donor: string;
  kind: "PAC" | "Personal";
  amount: number;
  date: string | null;
  source: string;
  detail: string;
};

export type CompanyTie = { company: Entity; amount: number; gifts: Contribution[] };

const members = new Map(legislators.flatMap((p) =>
  p.fec.map((id) => [id, p] as const)));
const byMember = new Map<string, Map<string, CompanyTie>>();
const committees = new Map(fec.companyPacSummaries.map((pac) => [pac.committeeId, pac]));
const officers = new Map(executives.map((person) => [person.slug, person]));

// One member may run for more than one office. Match candidate IDs first,
// then combine contributions by congressional member and company affiliation.
function add(member: Legislator, company: Entity, gift: Contribution) {
  const ties = byMember.get(member.id) ?? new Map<string, CompanyTie>();
  const tie = ties.get(company.slug) ?? { company, amount: 0, gifts: [] };
  tie.gifts.push(gift);
  tie.amount = (Math.round(tie.amount * 100) + Math.round(gift.amount * 100)) / 100;
  ties.set(company.slug, tie);
  byMember.set(member.id, ties);
}

for (const gift of fec.companyPacGifts) {
  const member = members.get(gift.candidateId);
  const company = entityBySlug(gift.entity);
  const pac = committees.get(gift.committeeId);
  if (!member || company?.type !== "company" || pac?.entity !== company.slug ||
      !company.fec.includes(gift.committeeId) || !["H", "S"].includes(gift.office)) continue;
  // The bulk export sometimes ends a candidate's name with a suffix like Jr.
  const source = new URL(gift.sourceUrl);
  source.searchParams.set("recipient_name", member.last);
  add(member, company, {
    donor: company.name + " PAC", kind: "PAC", amount: gift.amount, date: gift.last,
    source: source.href, detail: `${pac.name} · ${raceLabel(gift)} · ${gift.count} ${gift.count === 1 ? "entry" : "entries"}`,
  });
}

for (const gift of fec.executiveGifts) {
  // A party or leadership PAC can also carry a candidate ID in the committee file.
  if (!gift.candidateId || !["H", "S"].includes(gift.committeeType ?? "") ||
      gift.candidateId[0] !== gift.committeeType) continue;
  const member = members.get(gift.candidateId);
  const officer = officers.get(gift.person);
  const company = officer && entityBySlug(officer.org);
  if (!member || !officer || company?.type !== "company" || !company.match) continue;
  // Require the employer on this filing, even for founders with other affiliations.
  const employer = gift.reportedEmployer.trim();
  const matches = new RegExp(company.match, "i").test(employer)
    || (company.slug === "openai" && /^(OAI|OPEN AI)$/i.test(employer));
  if (!matches) continue;
  add(member, company, {
    donor: officer.name, kind: "Personal", amount: gift.amount, date: gift.date,
    source: gift.sourceUrl, detail: `${employer} · ${gift.committeeName}`,
  });
}

const reportedEmployers = new Set(fec.employerCampaigns.map((item) => item.entity));
export const campaignCompanies = entities.filter((e) => e.type === "company" &&
  (e.fec.length || reportedEmployers.has(e.slug) || executives.some((officer) => officer.org === e.slug)))
  .sort((a, b) => a.name.localeCompare(b.name, "en"));

export function contributionSplit(tie: CompanyTie) {
  const pac = tie.gifts.reduce((sum, gift) => gift.kind === "PAC" ? sum + Math.round(gift.amount * 100) : sum, 0);
  return { pac: pac / 100, personal: (Math.round(tie.amount * 100) - pac) / 100 };
}

// Profiles also cover former members. Only the directory ranks sitting members.
export function memberCompanyTies(memberId: string) {
  const ties = [...(byMember.get(memberId)?.values() ?? [])].filter((tie) => tie.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.company.name.localeCompare(b.company.name, "en"));
  let rank = 1;
  return ties.map((tie, i) => {
    if (i && ties[i - 1].amount !== tie.amount) rank = i + 1;
    const tied = tie.amount === ties[i - 1]?.amount || tie.amount === ties[i + 1]?.amount;
    return { ...tie, ...contributionSplit(tie), rank, tied };
  });
}

// Pin matches in addition to the largest contributions. Keep the source order,
// amount ranks and bar scale independent of this display preference.
export function campaignTiePreview(ties: ReturnType<typeof memberCompanyTies>, limit = ties.length) {
  const pinned = ties.filter(tie => priorityCompanySlugs.includes(tie.company.slug))
    .sort((a, b) => compareCompanyPriority(a.company.slug, b.company.slug));
  const visible = [...pinned, ...ties.slice(0, limit).filter(tie => !pinned.includes(tie))];
  const rest = ties.slice(limit).filter(tie => !pinned.includes(tie));
  return { visible, rest, hasPins: pinned.length > 0 };
}

export function campaignRecipients(company: string) {
  const rows = legislators.flatMap((member) => {
    if (!member.current || !byMember.get(member.id)?.has(company)) return [];
    const ties = memberCompanyTies(member.id);
    const selected = ties.find((tie) => tie.company.slug === company);
    if (!selected) return [];
    return [{ member, selected, others: ties.filter((tie) => tie !== selected) }];
  }).sort((a, b) => b.selected.amount - a.selected.amount ||
    a.member.last.localeCompare(b.member.last, "en") || a.member.name.localeCompare(b.member.name, "en"));
  const cutoff = rows[4]?.selected.amount ?? 0;
  let rank = 1;
  return rows.filter((row) => row.selected.amount >= cutoff).map((row, i) => {
    if (i && rows[i - 1].selected.amount !== row.selected.amount) rank = i + 1;
    return { ...row, rank };
  });
}

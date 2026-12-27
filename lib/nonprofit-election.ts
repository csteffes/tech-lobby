import records from "@/data/nonprofit-election.json";
import { legislators } from "@/lib/congress";
import { fec } from "@/lib/fec";
import { electionCycle, publicFirstReceipts, totalReceipts } from "@/lib/nonprofit-election-receipts";

export const electionReviewed = records.reviewed;
export const electionPacs = records.pacs;
export const publicKnowledgeReports = records.publicKnowledge;
export const electioneeringCommunications = records.communications;
export { electionCycle, publicFirstReceipts };
export type ReviewedPac = (typeof electionPacs)[number];
export type CampaignPayment = ReviewedPac["gifts"][number];
const ari = "americans-for-responsible-innovation";
const actionHref = "/nonprofits/public-first-action#election";
const communicationLink = {
  href: "/nonprofits/public-first-action#electioneering",
  label: "Public First Action · electioneering communication",
};
const members = new Map(legislators.flatMap((person) => person.fec.map((id) => [id, person] as const)));

export function electionMember(candidateId: string | null) {
  return candidateId ? members.get(candidateId) : undefined;
}

export function electionPac(slug: string) {
  return electionPacs.find((pac) => pac.slug === slug);
}

export function electionCommitteeUrl(id: string, cycle = electionCycle) {
  return `https://www.fec.gov/data/committee/${id}/?cycle=${cycle}`;
}

export function disclosureUrl(id: string) {
  return `https://lda.gov/filings/public/contribution/${id}/print/`;
}

// Date-filtered official tables work without the FEC image server. The
// transaction ID beside each link distinguishes multiple same-day payments.
export function electionRecordUrl(committeeId: string, date: string, recipient?: string) {
  const [year, month, day] = date.split("-");
  const formatted = [month, day, year].join("/");
  const query = new URLSearchParams({
    committee_id: committeeId,
    two_year_transaction_period: String(Number(year) + Number(year) % 2),
    min_date: formatted,
    max_date: formatted,
    ...(recipient ? { recipient_name: recipient } : { contributor_name: "PUBLIC FIRST ACTION" }),
  });
  return `https://www.fec.gov/data/${recipient ? "disbursements" : "receipts"}/?${query}`;
}

export function electionMoney(amount: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency", currency: "USD", minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount);
}

// The recipient's independent expenditures are context, never a use of an
// identified gift. Neither the main FEC summary nor LD-203s add transactions.
export const receiptCommittees = fec.superPacs.flatMap((committee) => {
  if (fec.cycle !== electionCycle) return [];
  const receipts = publicFirstReceipts.filter((r) => r.recipientId === committee.committeeId);
  if (!receipts.length) return [];
  const amount = totalReceipts(receipts);
  const spending = fec.independentExpenditures.filter((r) => r.committeeId === committee.committeeId);
  return [{ committee, receipts, amount, spending }];
}).sort((a, b) => b.amount - a.amount);

function pacLink(pac: ReviewedPac) {
  const label = pac.slug === ari ? "Americans for Responsible Innovation · ARI PAC"
    : pac.slug === "dentons-us-llp" ? "Dentons US LLP PAC" : "Bose Public Affairs Group · joint PAC";
  return { href: `/${pac.slug === ari ? "nonprofits" : "firms"}/${pac.slug}#election`, label };
}

export function electionLinksForCommittee(committeeId: string, cycle = electionCycle) {
  if (cycle !== electionCycle) return [];
  const links = electionPacs.filter((pac) =>
    pac.committeeId === committeeId || pac.gifts.some((gift) => gift.recipientId === committeeId),
  ).map(pacLink);
  if (electioneeringCommunications.some((entry) => entry.filerId === committeeId)) links.push(communicationLink);
  if (receiptCommittees.some(({ committee }) => committee.committeeId === committeeId)) {
    links.push({ href: actionHref, label: "Public First Action · receipts reported by this committee" });
  }
  return links;
}

export function electionLinksForCandidate(fecIds: readonly string[]) {
  const ids = new Set(fecIds);
  const links = electionPacs.filter((pac) =>
    pac.gifts.some((gift) => gift.amount > 0 && ids.has(gift.candidateId)),
  ).map(pacLink);
  if (electioneeringCommunications.some((entry) => entry.candidates.some(c => ids.has(c.candidateId)))) links.push(communicationLink);
  for (const { committee, spending } of receiptCommittees) {
    if (spending.some((row) => row.candidateId && ids.has(row.candidateId))) {
      links.push({ href: actionHref, label: `${committee.name} · independent spending and Public First Action receipts` });
    }
  }
  return links;
}

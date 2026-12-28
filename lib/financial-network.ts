import records from "@/data/financial-network.json";
import coverage from "@/data/fec-coverage.json";
import { memberCompanyTies } from "@/lib/campaign-ties";
import { formatDay, legislators, seatLabel, type Legislator } from "@/lib/congress";
import { entityBySlug, entityName, fec, transactionDates } from "@/lib/fec";

type Parent = { name: string; slug: string; since?: string; source: string };
const spaceParent = {
  name: "SpaceX", slug: "spacex", since: "2026-02-02",
  source: "https://www.sec.gov/Archives/edgar/data/1181412/000162828026040874/spacexukfwp.htm",
};
const parents = new Map<string, Parent>([
  ["xai", spaceParent], ["x-corp", spaceParent],
  ["google", { name: "Alphabet", slug: "alphabet", source: "https://abc.xyz/investor/founders-letters/2015/" }],
  ["linkedin", { name: "Microsoft", slug: "microsoft", source: "https://blogs.microsoft.com/blog/2016/12/08/microsoft-and-linkedin-begin-journey-to-empower-professionals-around-the-world-to-achieve-more/" }],
  ["red-hat", { name: "IBM", slug: "ibm", source: "https://www.ibm.com/investor/news/ibm-completes-acquisition-of-red-hat" }],
]);

export type Funding = {
  company: string; donor: string; committeeId: string; name: string; date: string;
  amount: number; source: string; via?: string; transfer?: string; transferUrls?: Record<string, string>;
};
const funding = records.funding as Funding[];
const filingUrls: Record<string, string> = coverage.filingUrls;
// Subtract all candidate rows before applying the sitting-member filter.
// An entire committee held for a statement mismatch is disclosed separately.
const assignedCents = new Map<string, number>();
for (const row of records.spending) {
  assignedCents.set(row.committeeId, (assignedCents.get(row.committeeId) ?? 0) + Math.round(row.amount * 100));
}
const unmatchedSpending = Object.entries(coverage.committees).flatMap(([id, committee]) => {
  if (!committee.reconciled || committee.scheduled == null) return [];
  const cents = Math.round(committee.scheduled * 100) - (assignedCents.get(id) ?? 0);
  return cents > 0 ? [{
    id, amount: cents / 100, name: funding.find(row => row.committeeId === id)?.name ?? id,
    source: `https://www.fec.gov/data/committee/${id}/?cycle=${records.cycle}`,
  }] : [];
});
const members = new Map(legislators.filter(m => m.current).flatMap(m => m.fec.map(id => [id, m] as const)));
const pacs = new Map(fec.companyPacSummaries.map(p => [p.committeeId, p]));
const documentUrl = (image: string) => "https://docquery.fec.gov/cgi-bin/fecimg/?" + image;

export type NetworkEntry = {
  name: string; amount: number; source: string; detail: string;
  committeeId?: string; recordsUrl?: string; correction?: string;
};
type Group = { member: Legislator; entries: NetworkEntry[]; cents: number };
function ranking(pairs: [Legislator, NetworkEntry][]) {
  const groups = new Map<string, Group>();
  for (const [member, entry] of pairs) {
    const group = groups.get(member.id) ?? { member, cents: 0, entries: [] as NetworkEntry[] };
    group.cents += Math.round(entry.amount * 100);
    group.entries.push(entry);
    groups.set(member.id, group);
  }
  const sorted = [...groups.values()].filter(g => g.cents > 0).sort((a, b) =>
    b.cents - a.cents || a.member.last.localeCompare(b.member.last, "en") || a.member.name.localeCompare(b.member.name, "en"));
  let rank = 1;
  const rows = sorted.filter(group => group.cents >= (sorted[4]?.cents ?? 0)).map(({ member, cents, entries }, i) => {
    if (i && sorted[i - 1].cents !== cents) rank = i + 1;
    const tied = sorted[i - 1]?.cents === cents || sorted[i + 1]?.cents === cents;
    const { name, slug, id, party } = member;
    return { id, name, slug, party, seat: seatLabel(member), amount: cents / 100, rank, tied, entries };
  });
  return { rows, count: sorted.length, amount: sorted.reduce((sum, row) => sum + row.cents, 0) / 100 };
}

type Check = typeof records.pacGifts[number];

function pacEntry(gift: Check, slug: string): NetworkEntry {
  const race = gift.election.replace(/^P/, "Primary ").replace(/^G/, "General ");
  return {
    name: entityName(slug) + " PAC", amount: gift.amount, source: documentUrl(gift.image),
    detail: [formatDay(gift.date), race, gift.recipient].filter(Boolean).join(" · "),
    ...(gift.reported === gift.candidate ? {} : {
      correction: (gift.reported || "Missing ID") + " → " + gift.candidate,
      recordsUrl: "https://www.fec.gov/data/committee/" + gift.recipient + "/?cycle=" + records.cycle,
    }),
  };
}

const corrected = records.pacGifts.filter(g => g.reported !== g.candidate);

export function correctedChecks(member: Legislator, slug: string) {
  return corrected.filter(g => member.fec.includes(g.candidate) && pacs.get(g.pac)?.entity === slug)
    .map(g => pacEntry(g, slug));
}

function pacRanking(slug?: string, since?: string) {
  const pairs: [Legislator, NetworkEntry][] = [];
  if (!slug) return ranking(pairs);
  for (const gift of records.pacGifts) {
    const member = members.get(gift.candidate);
    if (!member || pacs.get(gift.pac)?.entity !== slug || (since && (!gift.date || gift.date < since))) continue;
    pairs.push([member, pacEntry(gift, slug)]);
  }
  return ranking(pairs);
}

// Reuse the identical named-officer and reported-employer checks used on profiles.
function leaderRanking(slug: string) {
  const pairs: [Legislator, NetworkEntry][] = [];
  for (const member of legislators) {
    if (!member.current) continue;
    const tie = memberCompanyTies(member.id).find(t => t.company.slug === (slug === "xai" ? "spacex" : slug));
    for (const gift of tie?.gifts ?? []) {
      if (gift.kind !== "Personal" || (slug === "xai" && gift.donor !== "Elon Musk")) continue;
      pairs.push([member, {
        name: gift.donor, amount: gift.amount, source: gift.source, detail: formatDay(gift.date) + " · " + gift.detail,
      }]);
    }
  }
  return ranking(pairs);
}

function expenditure(row: typeof records.spending[number]): NetworkEntry {
  const { committeeId, candidate, amount, count, first, last, side, image, matched } = row;
  const dates = first === last ? formatDay(first) : formatDay(first) + " – " + formatDay(last);
  const query = new URLSearchParams({
    committee_id: committeeId, cycle: String(records.cycle), support_oppose_indicator: side,
    // A candidate ID filter would hide reports where the ID field was blank.
    ...(matched ? {} : { candidate_id: candidate }),
  });
  return {
    committeeId, name: funding.find(f => f.committeeId === committeeId)!.name,
    amount, detail: dates + " · " + count + (count === 1 ? " entry" : " entries") +
      (matched ? " · " + matched + " matched by full name and race" : ""),
    source: image ? documentUrl(image) : filingUrls[row.file],
    recordsUrl: "https://www.fec.gov/data/independent-expenditures/?" + query,
  };
}

export function memberSpending(member: Legislator) {
  return records.spending.filter(r => member.fec.includes(r.candidate)).map(r => ({
    side: r.side, entry: expenditure(r), paths: funding.filter(p => p.committeeId === r.committeeId),
  })).sort((a, b) => b.entry.amount - a.entry.amount);
}

export function financialNetwork(slug: string) {
  const parent = parents.get(slug);
  const name = ({ "x-corp": "X Corp.", linkedin: "LinkedIn", "red-hat": "Red Hat" } as Record<string, string>)[slug] ?? entityName(slug);
  const pac = fec.companyPacSummaries.find(p => p.entity === slug);
  const paths = funding.filter(f => slug === "xai" ? f.company === "spacex" && f.donor === "Elon Musk" : f.company === slug);
  // Count each committee's spending once per candidate and side even if several
  // donors or transfers connect it to the selected company.
  const linked = new Set(paths.map(f => f.committeeId));
  const support: [Legislator, NetworkEntry][] = [];
  const oppose: [Legislator, NetworkEntry][] = [];
  for (const row of records.spending) {
    const member = members.get(row.candidate);
    if (!member || !linked.has(row.committeeId)) continue;
    (row.side === "S" ? support : oppose).push([member, expenditure(row)]);
  }
  return {
    slug, name, parent, paths, pac, asOf: formatDay(transactionDates(fec).summaries),
    checksDate: formatDay(transactionDates(fec).pac), giftsDate: formatDay(transactionDates(fec).individual),
    direct: pacRanking(slug), leadership: leaderRanking(slug), parentPac: pacRanking(parent?.slug, parent?.since),
    pending: (records.held as string[]).filter(id => linked.has(id)),
    unmatched: unmatchedSpending.filter(row => linked.has(row.id)),
    support: ranking(support), oppose: ranking(oppose),
  };
}

export function networkKey(slug: string) {
  return entityBySlug(slug)?.type === "company" || parents.has(slug) ? slug : undefined;
}

export type FinancialNetwork = ReturnType<typeof financialNetwork>;

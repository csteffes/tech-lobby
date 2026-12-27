import { registrantLabel } from "@/lib/firms";
import { coLeads, employeeSamples, endorsements, interests, publicKnowledge, relatedPositions } from "@/lib/bill-tie-sources";
import { formatDay, legislatorById, type Bill, type Legislator } from "@/lib/congress";
import { entities, executives, fec, superPacBySlug } from "@/lib/fec";
import { billClients } from "@/lib/filing-bills";
import type { Filing } from "@/lib/format";
import { publicFirstTransfers } from "@/lib/nonprofit-election-receipts";
import { electionMoney } from "@/lib/nonprofit-election";
import { giftsForNonprofit } from "@/lib/nonprofit-gifts";
import { giftValue } from "@/lib/nonprofit-records";
import { matchesScope, periodLabel, snapshot } from "@/lib/snapshot";

type Link = { label: string; url: string };
type Kind = "Lobbying" | "Endorsement" | "Related position" | "Nonprofit" | "Financial disclosure" | "PAC" | "Executive" | "Employees" | "Independent spending";
type RecordItem = { kind: Kind; text: string; sources: Link[]; role?: string; campaignAmount?: number; latestGift?: string };
export type TechTie = { slug: string; records: RecordItem[] };
// A ranked list split into three contiguous groups. Keeping the cutoffs lets
// the browser label a searched firm correctly even when it was below the fold.
export type TiePreview = { slugs: string[]; direct: number; nonprofit: number; overlaps: number };

// Additional tech firms in official records without a lobbying profile.
export const extraNames: Record<string, string> = {
  "sv-angel": "SV Angel", greylock: "Greylock", "8vc": "8VC",
  "farsight-studios": "FarSight Studios", "farsight-technologies": "FarSight Technologies",
  tiktok: "TikTok", snap: "Snap", bumble: "Bumble", "match-group": "Match Group",
  perplexity: "Perplexity", duckduckgo: "DuckDuckGo",
};
const tech = new Map(snapshot.companies.filter(c => matchesScope(c.orgType, "tech-company")).map(c => [c.slug, c.name]));
const nameOf = (slug: string) => tech.get(slug) ?? extraNames[slug];
const profile = new Map(entities.filter(e => e.type === "company" || e.type === "venture")
  .map(e => [e.slug, e.profileSlug ?? (e.slug === "palantir" ? "palantir-technologies" : e.slug)]));
const link = (label: string, url: string) => ({ label, url });
type Add = (slug: string, item: RecordItem) => void;

// Personal contributions require both a tracked name and a corroborating
// employer. For a founder with multiple affiliations use the reported one.
const employers: Record<string, RegExp> = {
  a16z: /\b(?:A16Z|ANDREESSEN|AH CAPITAL|AH PARTNERS)\b/i, microsoft: /\bMICROSOFT\b/i,
  spacex: /\bSPACEX\b/i, palantir: /\bPALANTIR\b/i, openai: /\b(?:OPEN ?AI|OAI)\b/i,
  "sv-angel": /\bSV ANGEL\b/i, greylock: /\bGREYLOCK\b/i, "8vc": /\b8VC\b/i,
  anthropic: /\bANTHROPIC\b/i, google: /\b(?:GOOGLE|ALPHABET)\b/i,
  "meta-platforms": /\b(?:META PLATFORMS|FACEBOOK)\b/i, nvidia: /\bNVIDIA\b/i,
};

function lawmakerRecords(member: Legislator, bill: Bill, add: Add) {
  const ids = new Set(member.fec.filter(id => /^[HS]/.test(id)));
  for (const row of interests) {
    if (row.member === member.id) add(row.company, {
      kind: "Financial disclosure", text: row.text, sources: [link("House disclosure", row.url)],
    });
  }
  for (const row of employeeSamples) {
    if (row.member === member.id) add(row.company, { kind: "Employees", text: row.text, sources: row.sources });
  }
  for (const gift of fec.companyPacGifts) {
    const slug = profile.get(gift.entity);
    if (!slug || !ids.has(gift.candidateId) || gift.amount <= 0 || !gift.last ||
        !entities.some(e => e.slug === gift.entity && e.fec.includes(gift.committeeId))) continue;
    const source = new URL(gift.sourceUrl);
    source.searchParams.set("recipient_name", member.last);
    const timing = bill.stage === "law" && bill.latestAction.date && gift.last > bill.latestAction.date ? ", after enactment"
      : bill.introduced && gift.last < bill.introduced ? ", before introduction" : "";
    add(slug, {
      kind: "PAC", campaignAmount: gift.amount, latestGift: gift.last,
      text: nameOf(slug) + "’s affiliated PAC reported " + electionMoney(gift.amount) + " to " + member.name +
        "’s campaign in the " + fec.cycle + " cycle. Latest gift " + formatDay(gift.last) + timing + ".",
      sources: [link("FEC disbursements", source.href)],
    });
  }
  const personal = fec.executiveGifts.filter(g => g.candidateId && ids.has(g.candidateId) &&
    g.date && g.committeeType === g.candidateId[0] && g.person !== "greg-brockman");
  for (const person of executives) {
    const gifts = personal.filter(g => g.person === person.slug);
    const org = person.slug === "joe-lonsdale" ? "8vc" : person.org;
    if (!gifts.length || !gifts.every(g => employers[org]?.test(g.reportedEmployer))) continue;
    const net = gifts.reduce((sum, g) => sum + g.amount, 0);
    if (net <= 0) continue;
    // The same Schedule A image can contain separate primary and general
    // election entries. Link the page once without collapsing transactions.
    const pages = new Map<string, string[]>();
    for (const gift of gifts) {
      const lines = pages.get(gift.sourceUrl) ?? [];
      lines.push(formatDay(gift.date));
      pages.set(gift.sourceUrl, lines);
    }
    add(profile.get(org) ?? org, {
      kind: "Executive", campaignAmount: net,
      text: "The " + fec.cycle + " cycle records show " + electionMoney(net) + " in personal contributions from " +
        person.name + " to " + member.name + "’s campaign.",
      sources: [...pages].map(([url, dates]) => link([...new Set(dates)].join(", ") +
        (dates.length > 1 ? " · " + dates.length + " entries" : ""), url)),
    });
  }
  // Only explicitly documented committee paths. Never split a committee's
  // expenditures among its donors or count a transfer as a second donation.
  for (const ie of fec.independentExpenditures) {
    if (!ie.candidateId || !ids.has(ie.candidateId) || !ie.last || ie.amount <= 0) continue;
    const spender = superPacBySlug(ie.committee);
    if (!spender) continue;
    const spending = spender.name + " separately reported " + electionMoney(ie.amount) +
      " in independent spending " + (ie.side === "support" ? "supporting " : "opposing ") + member.name +
      " through " + formatDay(ie.last) + ".";
    const expense = link("FEC spending", ie.sourceUrl);
    const transfer = fec.superPacReceipts.find(r => r.committeeId === ie.committeeId && r.fromEntity === "leading-the-future");
    if (transfer && ie.last >= "2025-12-15") {
      for (const [donor, slug] of [["A16Z CAPITAL MANAGEMENT LLC", "a16z-andreessen-horowitz"],
        ["Greg Brockman", "openai"], ["PERPLEX AI INC.", "perplexity"]]) {
        const gift = fec.superPacReceipts.find(r => r.committee === "leading-the-future" && r.contributor === donor);
        if (!gift?.last || gift.last > ie.last) continue;
        const payer = donor === "Greg Brockman" ? "OpenAI co-founder Greg Brockman personally" : donor;
        add(slug, {
          kind: "Independent spending",
          text: payer + " gave to Leading the Future, which transferred funds to " + spender.name + ". " + spending +
            " The records don’t trace this donor’s money to those ads.",
          sources: [link("Donor receipt", gift.sourceUrl), link("PAC transfers", transfer.sourceUrl), expense],
        });
      }
    }
    // Public First PAC and Public First Action are different entities.
    // Anthropic's restricted grants cannot establish an election link.
    const personalGift = fec.executiveGifts.find(g => g.person === "dario-amodei" && g.committeeId === "C00930503");
    const transferAfterGift = publicFirstTransfers.find(r => r.recipientId === ie.committeeId &&
      personalGift?.date && personalGift.date <= r.date && r.date <= ie.last!);
    if (personalGift && transferAfterGift) add("anthropic", {
      kind: "Independent spending",
      text: "Dario Amodei personally gave to Public First, which transferred funds to " + spender.name + ". " + spending +
        " The records don’t trace his money to those ads. Anthropic’s separate grants to Public First Action excluded election spending.",
      sources: [link("Personal gift", personalGift.sourceUrl),
        link("Transfer", "https://docquery.fec.gov/cgi-bin/fecimg/?" + transferAfterGift.image), expense,
        link("Grant restrictions", "https://www.anthropic.com/news/donation-public-first-action")],
    });
  }
}

function nonprofitRecords(bill: Bill, clients: ReturnType<typeof billClients>, add: Add) {
  const pk = publicKnowledge[bill.slug];
  if (pk) {
    for (const gift of giftsForNonprofit("public-knowledge")) {
      if (gift.date !== "2025" || gift.donorType !== "company" || gift.connection !== "direct") continue;
      const slug = gift.companySlug ?? (gift.donor === "TikTok" ? "tiktok" : "");
      if (!nameOf(slug)) continue;
      add(slug, {
        kind: "Nonprofit",
        text: "Public Knowledge listed " + gift.donor + " at " + giftValue(gift) + " in 2025. " + pk[0] +
          " The donor’s position and use of its gift cannot be inferred.",
        sources: [link("Donor list", gift.sources[0].url), link("Group statement", pk[1])],
      });
    }
  }
  const ari = "americans-for-responsible-innovation";
  const report = clients.get(ari)?.[0];
  if (report) {
    for (const gift of giftsForNonprofit(ari)) {
      if (!gift.companySlug || gift.donorType !== "network" || !gift.role) continue;
      add(gift.companySlug, {
        kind: "Nonprofit", text: "Americans for Responsible Innovation named this bill and lists " + gift.donor +
          " as a supporter. " + gift.role + " The donor list gives no date, amount or evidence of a corporate payment.",
        sources: [link("Lobbying filing", report.documentUrl), ...gift.sources.map(s => link(s.title, s.url))],
      });
    }
  }
}

export function tieGroup(tie: TechTie) {
  if (tie.records.some(r => r.kind === "Lobbying" || r.kind === "Endorsement")) return 0;
  return tie.records.some(r => r.kind === "Nonprofit") ? 1 : 2;
}

// A restricted nonprofit grant or an outside group's independent spending
// is not a contribution to a lawmaker.
function overlap(tie: TechTie) {
  return tieGroup(tie) === 0 && tie.records.some(r =>
    ["PAC", "Executive", "Employees", "Financial disclosure"].includes(r.kind));
}

export function lobbyingRecord(bill: Bill, filings: Filing[]) {
  const count = new Set(filings.map(f => f.periodId)).size;
  const record: RecordItem = {
    kind: "Lobbying",
    text: filings.length + (filings.length === 1 ? " report names " : " reports name ") + bill.label +
      " across " + count + (count === 1 ? " quarter." : " quarters.") + " No bill-specific dollar amount is reported.",
    sources: filings.map(f => link(periodLabel(f.periodId) + " · " + registrantLabel(f), f.documentUrl)),
  };
  return { count, record };
}

export function billTies(bill: Bill, clients = billClients(bill.slug)): TechTie[] {
  const byCompany = new Map<string, TechTie>();
  const quarters = new Map<string, number>();
  const add: Add = (slug, item) => {
    if (!nameOf(slug)) return;
    const row = byCompany.get(slug) ?? { slug, records: [] };
    row.records.push(item);
    byCompany.set(slug, row);
  };
  for (const [slug, filings] of clients) {
    if (!tech.has(slug)) continue;
    const { count, record } = lobbyingRecord(bill, filings);
    quarters.set(slug, count);
    add(slug, record);
  }
  for (const item of endorsements) {
    if (!item.bills.includes(bill.slug)) continue;
    for (const slug of item.companies) add(slug, {
      kind: "Endorsement",
      text: "The " + item.date + " statement identifies " + (slug === "google" && item.youtube
        ? "Google’s YouTube" : nameOf(slug)) + " as a supporter.",
      sources: [link(item.publisher, item.url)],
    });
  }
  for (const item of relatedPositions) {
    if (!item.bills.includes(bill.slug)) continue;
    for (const slug of item.companies) {
      if (clients.has(slug)) add(slug, {
        kind: "Related position", text: item.text, sources: [link(item.label, item.url)],
      });
    }
  }
  nonprofitRecords(bill, clients, add);
  const leads = coLeads[bill.slug];
  const people = [bill.sponsor, ...leads?.ids.filter(id => bill.cosponsors.some(c => c.original && c.id === id)) ?? []];
  for (const id of new Set(people)) {
    const person = legislatorById(id);
    if (!person) continue;
    const sponsor = id === bill.sponsor;
    lawmakerRecords(person, bill, (slug, item) => add(slug, {
      ...item, role: (sponsor ? "Sponsor" : "Co-lead") + " · " + person.name,
      sources: [...item.sources, link(sponsor ? "Sponsorship" : "Co-lead role", sponsor ? bill.url : leads.url)],
    }));
  }

  // Keep bill-specific records ahead of indirect links, even if the latter
  // involve large amounts. A repeated filing in one quarter is not a new signal.
  const breadth = (tie: TechTie) => new Set(tie.records.map(r => r.kind)).size;
  const has = (tie: TechTie, kind: Kind) => Number(tie.records.some(r => r.kind === kind));
  const largest = (tie: TechTie) => Math.max(...tie.records.map(r => r.campaignAmount ?? 0));
  return [...byCompany.values()].sort((a, b) =>
    tieGroup(a) - tieGroup(b) || Number(overlap(b)) - Number(overlap(a)) ||
    has(b, "Financial disclosure") - has(a, "Financial disclosure") ||
    breadth(b) - breadth(a) || has(b, "Endorsement") - has(a, "Endorsement") ||
    (quarters.get(b.slug) ?? 0) - (quarters.get(a.slug) ?? 0) ||
    largest(b) - largest(a) ||
    nameOf(a.slug).localeCompare(nameOf(b.slug)));
}

export function tiePreview(ties: TechTie[]): TiePreview {
  return {
    slugs: ties.map(t => t.slug),
    overlaps: ties.filter(overlap).length,
    direct: ties.filter(t => tieGroup(t) === 0).length,
    nonprofit: ties.filter(t => tieGroup(t) === 1).length,
  };
}

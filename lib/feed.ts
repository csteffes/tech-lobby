import { bills, formatDay, registerDocs } from "@/lib/congress";
import { evidence, orgName } from "@/lib/evidence";
import { entityName, fec } from "@/lib/fec";
import { formatMoney } from "@/lib/format";
import { snapshot } from "@/lib/snapshot";

export type FeedItem = {
  id: string;
  date: string;
  kind: "lobbying" | "campaign" | "legislation" | "vote" | "regulation" | "policy";
  title: string;
  summary: string;
  why: string;
  entities: { slug: string; name: string }[];
  legislation: { slug: string; label: string } | null;
  amount: number | null;
  source: { label: string; url: string };
  href: string | null;
};

const KIND_LABEL: Record<FeedItem["kind"], string> = {
  lobbying: "Lobbying filing",
  campaign: "Campaign money",
  legislation: "Legislation",
  vote: "Vote",
  regulation: "Federal Register",
  policy: "Policy development",
};

export function kindLabel(kind: FeedItem["kind"]): string {
  return KIND_LABEL[kind];
}

let cache: FeedItem[] | null = null;

/** Built from the same records the rest of the site shows, newest first. */
export function feedItems(): FeedItem[] {
  if (cache) return cache;
  const items: FeedItem[] = [];
  const periodLabel = (id: string) => snapshot.periods.find((p) => p.id === id)?.label ?? id;

  // Lobbying: the largest filings posted in the latest quarter, one per organization.
  const seenCompany = new Set<string>();
  for (const filing of snapshot.filings) {
    if (filing.periodId !== snapshot.latestPeriodId || !filing.posted || filing.amount == null) continue;
    if (seenCompany.has(filing.companySlug)) continue;
    seenCompany.add(filing.companySlug);
    const bill = filing.bills?.[0];
    items.push({
      id: `lda-${filing.uuid}`,
      date: filing.posted.slice(0, 10),
      kind: "lobbying",
      title: `${filing.companyName}: ${formatMoney(filing.amount)} reported for ${periodLabel(filing.periodId)}`,
      summary: `${filing.registrantName === filing.clientName || filing.amountKind === "expenses" ? "In-house lobbying expenses" : `${filing.registrantName} reported income`} covering every issue lobbied that quarter. The filing discusses: ${filing.excerpt || "AI"}`,
      why: "Quarterly reports are the public record of who is paid to lobby and on what.",
      entities: [{ slug: filing.companySlug, name: filing.companyName }],
      legislation: bill ? { slug: bill, label: bills.find((b) => b.slug === bill)?.label ?? bill } : null,
      amount: filing.amount,
      source: { label: "LDA.gov filing", url: filing.documentUrl },
      href: `/companies/${filing.companySlug}`,
    });
    if (seenCompany.size >= 60) break;
  }

  // Campaign money: each candidate and committee pair.
  for (const item of fec.independentExpenditures) {
    if (!item.last) continue;
    items.push({
      id: `ie-${item.committeeId}-${item.candidateId ?? item.candidate}-${item.side}`,
      date: item.last,
      kind: "campaign",
      title: `${entityName(item.committee)} spent ${formatMoney(item.amount)} ${item.side === "support" ? "for" : "against"} ${item.candidate}`,
      summary: `${item.count} itemized independent expenditures from ${formatDay(item.first)} to ${formatDay(item.last)}.`,
      why: "Independent spending shows which candidates AI-funded committees back or oppose.",
      entities: [{ slug: item.committee, name: entityName(item.committee) }],
      legislation: null,
      amount: item.amount,
      source: { label: "FEC independent expenditures", url: item.sourceUrl },
      href: `/money/${item.committee}`,
    });
  }
  for (const item of fec.superPacReceipts) {
    if (!item.last || item.amount < 250_000) continue;
    items.push({
      id: `rcpt-${item.committeeId}-${item.contributor}`,
      date: item.last,
      kind: "campaign",
      title: `${item.contributor} gave ${formatMoney(item.amount)} to ${entityName(item.committee)}`,
      summary: item.kind === "tracked-committee" ? "Transfer between two tracked committees." : `${item.count} itemized ${item.count === 1 ? "receipt" : "receipts"}.`,
      why: "Donor records show who pays for the super PACs.",
      entities: [{ slug: item.committee, name: entityName(item.committee) }],
      legislation: null,
      amount: item.amount,
      source: { label: "FEC filing", url: item.sourceUrl },
      href: `/money/${item.committee}`,
    });
  }

  // Legislation: latest action on each AI bill that moved, plus votes.
  for (const bill of bills) {
    if (!bill.latestAction.date || bill.stage === "introduced") continue;
    items.push({
      id: `bill-${bill.slug}-${bill.latestAction.date}`,
      date: bill.latestAction.date,
      kind: "legislation",
      title: `${bill.label} ${bill.title}: ${bill.latestAction.text.slice(0, 140)}`,
      summary: bill.summary.slice(0, 300) || bill.officialTitle,
      why: "Movement on an AI bill changes what rules companies may face.",
      entities: [],
      legislation: { slug: bill.slug, label: bill.label },
      amount: null,
      source: { label: "Congress.gov", url: bill.url },
      href: `/bills/${bill.slug}`,
    });
  }

  for (const doc of registerDocs) {
    items.push({
      id: `fr-${doc.id}`,
      date: doc.date,
      kind: "regulation",
      title: doc.title,
      summary: doc.abstract || `${doc.type} from ${doc.agencies.join(", ")}.`,
      why: doc.commentsClose ? `Comments close ${formatDay(doc.commentsClose)}.` : "Executive actions and rules shape AI policy without a vote in Congress.",
      entities: [],
      legislation: null,
      amount: null,
      source: { label: "Federal Register", url: doc.url },
      href: null,
    });
  }

  // Curated policy developments, each with its own sources.
  for (const event of evidence.events) {
    const source = event.sources[0];
    if (!source) continue;
    items.push({
      id: `ev-${event.id}`,
      date: event.date.length === 7 ? `${event.date}-01` : event.date.length === 4 ? `${event.date}-01-01` : event.date,
      kind: "policy",
      title: event.title,
      summary: event.summary,
      why: event.why,
      entities: event.entities.map((slug) => ({ slug, name: orgName(slug) })),
      legislation: null,
      amount: event.amount,
      source: { label: source.publisher ? `${source.publisher}: ${source.title}` : source.title, url: source.url },
      href: null,
    });
  }

  cache = items.sort((a, b) => b.date.localeCompare(a.date));
  return cache;
}

import { deadlineClosed } from "@/lib/reporting-periods";
import { isOutsideFirmFiling } from "@/lib/firms";
import { firmDisplayName } from "@/lib/firm-name";
import {
  billBySlug, bills, billsRetrievedAt, congressLabel, registerRetrievedAt, legislatorById, legislators, registerDocs, votes, type Bill,
} from "@/lib/congress";
import { companySlugForEntity, evidence, issues, orgHref, orgName, type Source } from "@/lib/evidence";
import { cycleQuery, entityName, fec } from "@/lib/fec";
import { receiptLinks } from "@/lib/receipt-sources";
import { billClients, filingBillSlugs } from "@/lib/filing-bills";
import { formatMoney, type Filing } from "@/lib/format";
import { periodLabel, snapshot } from "@/lib/snapshot";
import { followKey } from "@/lib/watchlist";
import {
  feedDate, feedKinds, type FeedCoverage, type FeedKind, type FeedResults, type FeedRow, type FeedSource, type FeedTarget,
} from "@/lib/feed-display";

export { feedDate, feedHref, kindLabel } from "@/lib/feed-display";

export type FeedItem = FeedRow & {
  source: FeedSource;
  amount: number | null;
  href: string | null;
  entities: { slug: string; name: string }[];
  why: string;
  keys: string[];
  aliases: string[];
  matches: Record<string, string>;
  terms: string[];
};

const memberByFec = new Map(legislators.flatMap((p) => p.fec.map((id) => [id, p] as const)));
const memberBySlug = new Map(legislators.map((p) => [p.slug, p]));
const issueNames = new Map(issues.map((i) => [i.slug, i.name]));
const period = snapshot.latestPeriodId;
const quarter = periodLabel(period);

function sourceLabel(s: Source) {
  if (s.url.includes("/BILLSTATUS/")) return "Official status";
  if (s.url.includes("/BILLS-")) return "Bill text";
  if (s.url.includes("clerk.house.gov/Votes/")) return "House vote " + s.url.split("/").pop()?.slice(4);
  const roll = s.url.match(/senate\.gov\/legislative\/LIS\/roll_call_votes\/.*_(\d+)\./);
  if (roll) return "Senate vote " + Number(roll[1]);
  return s.publisher || s.title;
}

function addSource(item: FeedItem, source: FeedSource) {
  if (!item.sources.some((s) => s.url === source.url)) item.sources.push(source);
}

type RequiredFields = Pick<FeedRow, "id" | "kind" | "date" | "title" | "summary" | "status">;
function create(data: RequiredFields & Partial<FeedRow> & { source: FeedSource; amount?: number | null }): FeedItem {
  return {
    legislation: null, entities: [], amount: null, why: "", href: null,
    targets: [], aliases: [], details: [], links: [], keys: [], matches: {}, terms: [],
    sources: [data.source], ...data,
  };
}

function target(item: FeedItem, entry: FeedTarget) {
  const key = followKey(entry);
  if (!item.keys.includes(key)) item.keys.push(key);
  if (!item.targets.some((t) => followKey(t) === key)) item.targets.push(entry);
  if (entry.kind === "org" && !item.entities.some((e) => e.slug === entry.slug)) {
    item.entities.push({ slug: entry.slug, name: entry.name });
  }
  item.href ??= entry.href;
}

function addOrg(item: FeedItem, slug: string) {
  const canonical = companySlugForEntity(slug) ?? slug;
  const name = orgName(slug).replace(/\bOF\b/g, "of");
  const route = orgHref(slug);
  const href = item.kind === "campaign" && route?.startsWith("/money/") ? route + cycleQuery(fec.cycle) : route;
  if (href) target(item, { kind: "org", slug: canonical, href, name });
  else item.entities.push({ slug: canonical, name });
  if (!item.keys.includes("org:" + slug)) item.keys.push("org:" + slug);
}

function addPerson(item: FeedItem, id: string | null, relation: string, visible = true) {
  const member = legislatorById(id);
  if (!member) return;
  const entry = { kind: "person", slug: member.slug, name: member.name, href: "/people/" + member.slug };
  const key = followKey(entry);
  if (visible) target(item, entry);
  else if (!item.keys.includes(key)) item.keys.push(key);
  item.matches[key] = member.name + " · " + relation;
}

function addBill(item: FeedItem, bill: Bill) {
  if (!item.legislation) item.legislation = { slug: bill.slug, label: bill.label };
  target(item, { kind: "bill", slug: bill.slug, name: bill.label, href: "/bills/" + bill.slug });
  item.terms.push(bill.title, ...(bill.aliases ?? []));
}

// Only use verified bill-number references. A disclosure names a client, not
// that client's position, and the fee cannot be allocated to an individual bill.
function billContext(item: FeedItem, bill: Bill) {
  const clients = billClients(bill.slug);
  if (!clients.size) return;
  const example = clients.get("anthropic")?.find((f) => f.registrantName.startsWith("NAVIGATORS GLOBAL"))
    ?? clients.values().next().value?.[0];
  if (!example) return;
  const count = clients.size.toLocaleString("en-US");
  const label = count + (clients.size === 1 ? " lobbying client" : " lobbying clients");
  item.detailLabel = "Who’s in the filings?";
  const mention = clients.size === 1
    ? "A filing for " + example.companyName + " mentions " + bill.label + "."
    : "Filings for " + label + ", including " + example.companyName + ", mention " + bill.label + ".";
  item.summary += " " + mention;
  const specifics = example.uuid === "7b077098-cf19-45e1-a46c-f609c31f41de" && bill.slug === "s4784"
    ? "Navigators Global listed AI and export controls in its filing for Anthropic. " : "";
  item.details.unshift(specifics + "A reference alone does not establish a client’s position or a dollar amount for this bill.");
  item.links.push(
    { label: example.companyName + " filing", url: example.documentUrl },
    { label: label + " →", url: "/bills/" + bill.slug + "#lobbying" },
  );
  for (const slug of clients.keys()) {
    const key = "org:" + slug;
    if (!item.keys.includes(key)) item.keys.push(key);
    item.matches[key] = "A filing for " + clients.get(slug)![0].companyName + " mentions " + bill.label;
  }
}

function lobbying(items: FeedItem[]) {
  const records = snapshot.filings.filter((f) => f.posted);
  const expenses = new Map<string, Filing[]>();
  for (const f of records) {
    if (f.amount != null && f.amountKind === "expenses" && !isOutsideFirmFiling(f)) {
      const key = f.periodId + "/" + f.companySlug;
      expenses.set(key, [...(expenses.get(key) ?? []), f]);
    }
  }
  for (const filing of records) {
    const { amount, amountKind, companySlug, documentUrl } = filing;
    const quarter = periodLabel(filing.periodId);
    const name = filing.companyName.replace(/\bOF\b/g, "of");
    // An outside firm can check the expenses box. Credit the actual registrant.
    const own = !isOutsideFirmFiling(filing);
    const firm = firmDisplayName(filing.registrantName).replace(/ \(formerly .*\)$/, "");
    const money = amount == null ? null : formatMoney(amount);
    const reporter = own ? name : firm;
    const behalf = own ? "" : (money && amountKind === "income" ? " for work on behalf of " : " for ") + name;
    const title = money
      ? reporter + " reports " + money + " in lobbying " + (amountKind === "expenses" ? "expenses" : "income") + behalf
      : reporter + " files a lobbying disclosure" + behalf;
    const status = own ? (money ? "In-house expenses" : "In-house report")
      : !money ? "Outside firm" : amountKind === "expenses" ? "Reported expenses" : "Firm income";
    const item = create({
      id: "lda-" + filing.uuid, date: filing.posted!.slice(0, 10), kind: "lobbying", title, amount,
      reference: quarter, status: filing.replaces?.length ? "Amended · " + status : status,
      summary: (filing.replaces?.length ? "This update replaces an earlier disclosure. " : "") +
        (money ? "The figure covers all issues in this filing, including AI." : filing.amountStatus === "below-threshold"
          ? "The filer checked the box for less than $5,000." : "This filing mentions AI and gives no exact dollar amount."),
      source: { label: "LDA filing", url: documentUrl },
    });
    for (const prior of filing.replacedUuids ?? []) item.aliases.push("lda-" + prior);
    addOrg(item, companySlug);
    item.terms.push(filing.clientName, filing.registrantName);
    const clientReports = expenses.get(filing.periodId + "/" + companySlug) ?? [];
    if (!own && clientReports.length) {
      item.detailLabel = name + "’s own " + (clientReports.length === 1 ? "report" : "reports");
      for (const r of clientReports) {
        const filer = clientReports.length === 1 ? name : firmDisplayName(r.clientName);
        item.details.push(filer + " reported " + formatMoney(r.amount!) + " in " + quarter + " lobbying expenses across all issues.");
        item.links.push({ label: filer + " filing", url: r.documentUrl });
      }
      item.details.push("Outside fees may already be included. Do not add these figures.");
    }
    if (filing.excerpt) item.details.push("Issue excerpt · " + filing.excerpt.normalize("NFKC").replace(/\S*\.\.\.$/, "…"));
    const contacts = [filing.lobbiedHouse && "House", filing.lobbiedSenate && "Senate", ...filing.agencies].filter(Boolean);
    if (contacts.length) item.details.push("Reported contacts · " + contacts.join(", "));
    for (const slug of filingBillSlugs(filing)) {
      const bill = billBySlug(slug);
      if (bill) addBill(item, bill);
    }
    items.push(item);
  }
}

function campaign(items: FeedItem[]) {
  for (const gift of fec.independentExpenditures) {
    if (!gift.last) continue;
    const count = gift.count + (gift.count === 1 ? " expenditure" : " expenditures");
    const dates = gift.first && gift.first !== gift.last
      ? " from " + feedDate(gift.first) + " through " + feedDate(gift.last) : " on " + feedDate(gift.last);
    const item = create({
      id: "ie-" + gift.committeeId + "-" + (gift.candidateId ?? gift.candidate) + "-" + gift.side,
      date: gift.last, kind: "campaign", status: "Cumulative spending", amount: gift.amount,
      title: entityName(gift.committee) + "’s independent spending " +
        (gift.side === "support" ? "in support of " : "against ") + gift.candidate + " reaches " + formatMoney(gift.amount),
      summary: "The total covers " + count + dates + ".",
      source: { label: "FEC records", url: gift.sourceUrl },
    });
    addOrg(item, gift.committee);
    const candidate = memberByFec.get(gift.candidateId ?? "");
    if (candidate) addPerson(item, candidate.id, "Independent spending " + (gift.side === "support" ? "in support" : "in opposition"));
    item.terms.push(gift.committeeId, gift.candidateId ?? "");
    items.push(item);
  }
  for (const gift of fec.superPacReceipts) {
    if (!gift.last || gift.amount < 250_000) continue;
    const transfer = gift.kind === "tracked-committee";
    const item = create({
      id: "rcpt-" + gift.committeeId + "-" + gift.contributor, date: gift.last, kind: "campaign",
      status: transfer ? "Committee transfer" : "Cumulative receipts", amount: gift.amount,
      title: entityName(gift.committee) + " reports " + formatMoney(gift.amount) + " from " + gift.contributor,
      summary: gift.count === 1 ? "One itemized receipt in the 2025–26 election cycle." :
        "The committee reported " + gift.count + " receipts through " + feedDate(gift.last) + ".",
      source: { label: "FEC receipts", url: gift.sourceUrl }, sources: receiptLinks(gift),
    });
    addOrg(item, gift.committee);
    if (gift.fromEntity) addOrg(item, gift.fromEntity);
    item.terms.push(gift.committeeId);
    items.push(item);
  }
}

const easternTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", hour12: true, hour: "numeric", minute: "2-digit",
});

function commentTime(value: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return "";
  const time = easternTime.format(new Date(value)).replace(/:00(?=\s)/, "")
    .replace(/\sAM$/, " a.m.").replace(/\sPM$/, " p.m.");
  return " at " + time + " ET";
}

function register(items: FeedItem[], now: Date) {
  for (const doc of registerDocs) {
    const acus = doc.id === "2026-23539";
    const due = doc.commentsClose && doc.commentsClose >= doc.date ? doc.commentsClose : null;
    const closed = due && deadlineClosed(due, doc.deadlineTime, now);
    const abstract = doc.abstract.replace(/\\\d+\\/g, "").replace(/-{6,}/g, "").trim();
    const date = due && feedDate(due);
    const briefing = doc.id === "2026-26039" && due === "2027-01-25"
      ? "FDA will share comments received by Jan 15, 2027 with the committee. FDA will consider later comments through the public deadline." : "";
    const item = create({
      id: "fr-" + doc.id, date: doc.date, kind: "regulation",
      status: doc.deadlineNeedsReview ? "Check latest notice" : closed ? "Comment period ended" : due ? "Public comment" : doc.type === "Proposed Rule" ? "Proposed rule" : doc.type,
      title: acus ? "ACUS seeks input on how agencies use AI to decide cases" : doc.title,
      summary: doc.deadlineNeedsReview ? "Check the agency’s latest instructions before commenting." : date ? (closed ? "Comments closed " : "Comments due ") + date + commentTime(doc.deadlineTime) + "."
        : doc.agencies.join(", ") || doc.type,
      source: { label: due ? "Notice and submission details" : "Federal Register", url: doc.officialUrl ?? doc.url },
      detailLabel: "Notice details",
      details: [date ? doc.agencies.join(", ") : "", briefing, abstract, doc.docket ?? ""].filter(Boolean),
    });
    if (doc.relatedDeadlineNotice) addSource(item, { label: "Deadline update", url: "https://www.federalregister.gov/d/" + doc.relatedDeadlineNotice });
    if (due) addSource(item, { label: "Federal Register", url: doc.url });
    item.terms.push(doc.title, doc.id, ...doc.agencies);
    items.push(item);
  }
}

// Specific summaries are tied to the dates and sources in the evidence records.
// Preserve a chronological record even when a later event changes a bill's status.
const editorial: Record<string, Partial<Pick<FeedRow, "title" | "summary" | "status">>> = {
  "trump-says-will-sign": {
    title: "Trump tells NBC he plans to sign the chip export bill",
    summary: "The bill would require licenses for certain chip exports. As of Dec 25, 2026, the official record still showed it awaiting the president’s signature.",
  },
  "colorado-doj-repeal": {
    title: "Justice Department withdraws from xAI’s challenge to Colorado’s AI law",
    summary: "The department dismissed its intervention after saying Colorado had repealed the law xAI challenged.",
  },
  "s6088-to-president": {
    status: "Awaiting signature",
    summary: "The House passed the chip export bill 331–0 after the Senate approved it by unanimous consent. It went to the president on Dec 21.",
  },
  "senate-cloture-fails-s4784": {
    title: "Senate falls four votes short of advancing the defense bill",
    status: "Senate vote 340", summary: "The procedural vote was 56–42. The Senate’s version omitted a provision overriding state AI laws.",
  },
  "hr11244-fails": {
    title: "House fails to advance the defense bill containing chip controls",
    status: "House vote 366", summary: "The 205–216 vote fell short of the two-thirds needed. The bill included chip security and license provisions but no provision overriding state AI laws.",
  },
};

function policy(items: FeedItem[], byAction: Map<string, FeedItem>) {
  for (const event of evidence.events) {
    const sources = event.sources.map((s) => ({ label: sourceLabel(s), url: s.url }));
    if (!sources.length) continue;
    const label = event.legislation;
    const year = Number(event.date.slice(0, 4));
    const term = Math.floor((year - 1789) / 2) + 1;
    const congress = event.date.length === 10 && year % 2 === 1 && event.date.slice(5) < "01-03" ? term - 1 : term;
    const bill = label === "Public Law 119-21" ? billBySlug("hr1")
      : label && bills.find((b) => b.label === label && b.congress === congress);
    const action = label ? event.date + "/" + (bill ? bill.label : label) : "";
    let item = action ? byAction.get(action) : undefined;
    if (!item) {
      const status = event.confidence === "reported" ? "Reported" : /\bsigned\b|signs |became law|^enacted /i.test(event.title)
        ? "Enacted" : /vetoes/i.test(event.title) ? "Vetoed" :
          /introduce|draft|proposes/i.test(event.title) ? "Proposed" : "Confirmed";
      item = create({
        id: "ev-" + event.id, kind: "policy", date: event.date, reference: label ?? undefined, status,
        title: event.title, summary: event.summary.replaceAll("BILLSTATUS", "Official congressional records"),
        amount: event.amount, source: sources[0], ...editorial[event.id],
      });
      if (bill) {
        addBill(item, bill);
        item.aliases.push("bill-" + bill.slug + "-" + event.date);
      }
      if (action) byAction.set(action, item);
      items.push(item);
    } else {
      item.aliases.push("ev-" + event.id);
      if (label !== "H.R. 11244") item.details.push(event.summary);
    }
    for (const source of sources) addSource(item, source);
    if (event.id === "trump-says-will-sign") {
      addSource(item, { label: "Bill text", url: "https://www.govinfo.gov/content/pkg/BILLS-119s6088enr/html/BILLS-119s6088enr.htm" });
    }
    item.terms.push(event.title, event.summary, event.legislation ?? "");
    for (const slug of event.entities) {
      const person = memberBySlug.get(slug);
      if (person) addPerson(item, person.id, "Named in this update");
      else addOrg(item, slug);
    }
    if (event.issue) {
      const name = issueNames.get(event.issue);
      if (name) target(item, { kind: "issue", slug: event.issue, name, href: "/compare?issue=" + event.issue });
      else item.keys.push("issue:" + event.issue);
    }
  }
}

// Use reviewed objectives for context. A shared issue or a lobbying mention
// alone cannot tell us what an organization asked for.
const relatedRequests: Record<string, string[]> = {
  "ev-trump-says-will-sign": ["ari-pass-three-export-bills", "amodei-pass-export-bills-in-ndaa"],
  "ev-s6088-to-president": ["ari-pass-three-export-bills", "amodei-pass-export-bills-in-ndaa"],
  "ev-senate-cloture-fails-s4784": ["iti-reject-ndaa-export-amendments", "amodei-pass-export-bills-in-ndaa"],
  "ev-hr11244-fails": ["iti-reject-ndaa-export-amendments", "amodei-pass-export-bills-in-ndaa"],
  "ev-gain-omitted-from-law": ["nvidia-oppose-gain-ai", "microsoft-amazon-support-gain-ai"],
  "ev-sb53-signed": ["openai-sb53-parallel-framework-compliance", "anthropic-sb53-disclosure-detail"],
  "ev-sb1047-veto": ["anthropic-sb1047-narrow-preharm-enforcement", "anthropic-sb1047-audits-concern"],
};

function priorRequests(item: FeedItem) {
  const requests = relatedRequests[item.id];
  if (!requests) return;
  item.detailLabel ??= "Who asked for related changes?";
  if (item.reference === "S. 6088") {
    item.details.push("The bill combines provisions on chip licenses, equipment and security. Advocates had sought related changes through three separate measures.");
  }
  for (const id of requests) {
    const request = evidence.objectives.find((o) => o.id === id);
    if (!request || request.date >= item.date || !request.sources.length) continue;
    const name = orgName(request.entity);
    const label = name + " · " + feedDate(request.date);
    const key = "org:" + (companySlugForEntity(request.entity) ?? request.entity);
    addOrg(item, request.entity);
    item.matches[key] = name + " requested related changes on an earlier proposal";
    item.details.push(label + " · " + request.request);
    item.links.push({ label, url: "/objectives/" + id });
  }
}

export const billHeadlines: Record<string, string> = {
  hres1710: "House resolution would deny legal personhood to AI",
  hr11607: "Bill would let federal grant applicants request human review of AI decisions",
  hr11604: "House bill proposes retraining for workers displaced by AI or automation",
  hr11580: "Bill targets foreign extraction of features from closed U.S. AI models",
  s6062: "Senate bill would require human judgment in health insurance denials",
  s6035: "Senate bill would track AI’s effects on jobs and help workers who lose work",
  s6032: "Senate bill would require AI data centers to report energy and water use",
};

function legislation(items: FeedItem[], byAction: Map<string, FeedItem>) {
  for (const bill of bills) {
    const date = bill.latestAction.date ?? bill.introduced;
    if (!date) continue;
    const key = date + "/" + bill.label;
    const id = "bill-" + bill.slug + "-" + date;
    const source = { label: "Congress.gov", url: bill.url };
    const sponsor = legislatorById(bill.sponsor);
    const status = ({
      "passed-house": "Passed the House", "passed-senate": "Passed the Senate",
      reported: "Committee report", introduced: "Introduced", law: "Enacted",
    } as Record<string, string>)[bill.stage] ?? "Bill action";
    let item = byAction.get(key);
    if (item) {
      if (!item.aliases.includes(id)) item.aliases.push(id);
      item.kind = "legislation";
      addSource(item, source);
      if (bill.latestAction.text !== item.summary) item.details.push(bill.latestAction.text);
    } else {
      item = create({
        id, kind: "legislation", date, source, status: bill.stage === "introduced" && date !== bill.introduced ? "Bill action" : status,
        title: billHeadlines[bill.slug] ?? bill.title, summary: bill.latestAction.text || bill.officialTitle,
      });
      addBill(item, bill);
      byAction.set(key, item);
      items.push(item);
    }
    if (sponsor) {
      addPerson(item, sponsor.id, "Bill sponsor");
      item.details.push("Sponsored by " + sponsor.name + (bill.introduced ? " · Introduced " + feedDate(bill.introduced) : ""));
    }
    if (billHeadlines[bill.slug]) item.details.push("Official title · " + bill.officialTitle);
    const text = bill.summary || bill.officialTitle;
    if (text && ![item.title, item.summary].includes(text) && (!billHeadlines[bill.slug] || bill.summary)) {
      item.details.push((bill.summaryExcerpt ? "Congressional summary excerpt · " : "") + text);
    }
    for (const vote of bill.votes) {
      if (vote.date !== date || item.sources.some((s) => s.label === vote.chamber + " vote " + vote.roll)) continue;
      addSource(item, { label: vote.chamber + " vote " + vote.roll, url: vote.url });
    }
  }

  for (const vote of votes) {
    const bill = billBySlug(vote.bill);
    if (!bill) continue;
    const key = vote.date + "/" + (vote.amendment?.replace("SAMDT ", "S.Amdt. ") || bill.label);
    const id = "vote-" + vote.id;
    const status = vote.chamber + " vote " + vote.roll;
    const source = { label: status, url: vote.url };
    let item = byAction.get(key);
    if (!item) {
      item = create({
        id, date: vote.date, kind: "legislation", title: vote.subject, status, source,
        summary: vote.question + " · " + vote.result + " (" + vote.yes + "–" + vote.no + ")",
      });
      addBill(item, bill);
      items.push(item);
      byAction.set(key, item);
    } else {
      item.kind = "legislation";
      if (!item.aliases.includes(id)) item.aliases.push(id);
      item.status = status;
      if (!item.legislation) addBill(item, bill);
      if (!item.sources.some((s) => s.label === status)) addSource(item, source);
    }
    for (const [member, position] of Object.entries(vote.members)) addPerson(item, member, status + " · " + position, false);
  }
  for (const item of items) {
    if (item.kind !== "legislation" && item.kind !== "policy") continue;
    const bill = item.legislation && billBySlug(item.legislation.slug);
    if (bill) billContext(item, bill);
    priorRequests(item);
  }
}

// Preserve the actual date each member signed on. Match the existing update
// when it was the same day, otherwise return this event on the watchlist only.
function cosponsorships(items: FeedItem[], byAction: Map<string, FeedItem>) {
  for (const bill of bills) {
    for (const person of bill.cosponsors) {
      if (!person.date || !legislatorById(person.id)) continue;
      const key = person.date + "/" + bill.label;
      let item = byAction.get(key);
      if (!item) {
        item = create({
          id: "cosponsor-" + bill.slug + "-" + person.date, kind: "legislation", date: person.date,
          title: billHeadlines[bill.slug] ?? bill.title, status: "Cosponsorship",
          summary: "New cosponsorship recorded for " + bill.label + ".",
          legislation: { slug: bill.slug, label: bill.label },
          source: { label: "Congress.gov", url: bill.url + "/cosponsors" },
        });
        item.targets.push({ kind: "bill", slug: bill.slug, name: bill.label, href: "/bills/" + bill.slug });
        items.push(item);
        byAction.set(key, item);
      }
      addPerson(item, person.id, person.original ? "Original cosponsor" : "Joined as a cosponsor", false);
    }
  }
}

function provisions(items: FeedItem[], byAction: Map<string, FeedItem>) {
  for (const provision of evidence.provisions) {
    for (const [index, step] of provision.steps.entries()) {
      const entry = { kind: "provision", slug: provision.id, name: provision.name, href: "/provisions/" + provision.id };
      const key = step.date + "/" + step.vehicle;
      let item = byAction.get(key);
      if (!item) {
        const first = step.sources[0];
        if (!first) continue;
        item = create({
          id: "pv-" + provision.id + "-" + index, kind: "policy", date: step.date, status: "Provision history",
          reference: step.vehicle, title: provision.name, summary: step.text, source: { label: sourceLabel(first), url: first.url },
        });
        // Additional timeline steps are specific to following a provision or its issue.
        items.push(item);
      }
      target(item, entry);
      if (!item.keys.includes("issue:" + provision.issue)) item.keys.push("issue:" + provision.issue);
      item.terms.push(provision.name);
      for (const s of step.sources) addSource(item, { label: sourceLabel(s), url: s.url });
    }
  }
}

function byDate(a: FeedItem, b: FeedItem) {
  return b.date.localeCompare(a.date);
}

// These are the same published documents or individual transactions, identified
// by document number or by committee AND donor. Date and amount alone would
// conflate Greg and Anna Brockman's separate contributions on the same day.
function mergeVerifiedRecords(items: FeedItem[]) {
  const pairs = [
    ["ev-h200-rule", "fr-2026-00789"],
    ["ev-eo-14365-national-ai-framework", "fr-2025-23092"],
    ["ev-amodei-public-first-2026", "rcpt-C00930503-Dario Amodei"],
    ["ev-brockman-ltf-2025", "rcpt-C00916114-Greg Brockman"],
  ];
  for (const [eventId, recordId] of pairs) {
    const event = items.find((i) => i.id === eventId);
    const record = items.find((i) => i.id === recordId);
    if (!event || !record || event.date !== record.date || event.amount !== record.amount) continue;
    event.aliases.push(recordId);
    event.kind = record.kind;
    if (record.kind === "campaign") {
      event.status = "Individual contribution";
      event.details.push("The employer appears for identification. This is a personal gift.");
      event.targets = [...record.targets, ...event.targets.filter((t) => !record.keys.includes(followKey(t)))];
      event.href = record.href;
    } else {
      event.status = record.status;
      event.details.push(record.title, record.summary, ...record.details);
    }
    event.terms.push(record.title, recordId);
    for (const source of record.sources) addSource(event, source);
    items.splice(items.indexOf(record), 1);
  }
}

let cache: { deadlines: string; all: FeedItem[]; followed: FeedItem[]; byId: Map<string, FeedItem> } | undefined;
function index(now = new Date()) {
  const deadlines = registerDocs.filter(d => d.commentsClose && deadlineClosed(d.commentsClose, d.deadlineTime, now)).map(d => d.id).join("/");
  if (cache && cache.deadlines === deadlines) return cache;
  const items: FeedItem[] = [];
  const byAction = new Map<string, FeedItem>();
  policy(items, byAction);
  legislation(items, byAction);
  register(items, now);
  campaign(items);
  mergeVerifiedRecords(items);
  lobbying(items);
  const all = items.slice().sort(byDate);
  provisions(items, byAction);
  cosponsorships(items, byAction);
  const byId = new Map<string, FeedItem>();
  for (const item of items) {
    byId.set(item.id, item);
    for (const alias of item.aliases) byId.set(alias, item);
  }
  cache = { deadlines, all, followed: items.sort(byDate), byId };
  return cache;
}

export function feedItems(now?: Date): FeedItem[] {
  return index(now).all;
}

export function feedItemById(id: string) {
  const { byId } = index();
  const exact = byId.get(id);
  if (exact || !id.includes("%")) return exact;
  // Next may retain URL encoding in dynamic params for contributor names.
  try {
    return byId.get(decodeURIComponent(id));
  } catch {
    return undefined;
  }
}

export function feedCoverage(): FeedCoverage[] {
  const items = feedItems();
  const count = items.filter((i) => i.kind === "lobbying").length.toLocaleString("en-US");
  const descriptions: Record<FeedKind, [string, string?]> = {
    lobbying: [count + " dated AI disclosures through " + quarter + ", including those without an exact amount.", snapshot.retrievedAt ?? undefined],
    legislation: ["Latest action on tracked bills in the " + congressLabel + ", plus selected roll calls.", billsRetrievedAt],
    campaign: ["Independent spending by tracked super PACs and cumulative receipts of $250,000 or more per donor and committee.", fec.retrievedAt],
    policy: ["Selected developments from public records and reporting. Some dates are known only to the month."],
    regulation: ["Selected federal notices, rules and presidential documents. Deadlines reflect the cited notice.", registerRetrievedAt],
  };
  return (Object.keys(feedKinds) as FeedKind[]).map((kind) => ({
    kind, latest: items.find((i) => i.kind === kind)?.date ?? "", scope: descriptions[kind][0], retrieved: descriptions[kind][1],
  }));
}

function normalize(text: string) {
  return text.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "");
}

const searchable = new WeakMap<FeedItem, string>();
function searchText(item: FeedItem) {
  let text = searchable.get(item);
  if (!text) {
    text = [item.id, item.title, item.summary, item.status, item.reference, item.date, ...item.terms, ...item.details,
      ...item.entities.map((e) => e.name), ...item.targets.map((t) => t.name), ...item.sources.map((s) => s.label)]
      .filter(Boolean).map((s) => normalize(s!)).join(" ");
    searchable.set(item, text);
  }
  return text;
}

// Do not send the full filing collection, vote rosters or search index to clients.
export function publicRow(item: FeedItem, keys: string[] = []): FeedRow {
  const { id, date, kind, title, summary, status, reference, sources, legislation, targets, details, detailLabel, links } = item;
  const matched = keys.flatMap((key) => item.matches[key] || []);
  return { id, date, kind, title, summary, status, reference, sources, legislation, targets, details, detailLabel, links, matched };
}

export const PAGE_SIZE = 15;
export function feedPage({ q = "", kind = "", following, companies = [], offset = 0 }: {
  q?: string; kind?: string; following?: string[]; companies?: readonly string[]; offset?: number;
} = {}): FeedResults {
  const items = following ? index().followed : feedItems();
  const keys = new Set(following);
  const companyKeys = companies.map(slug => "org:" + slug);
  const reasons = [...new Set([...keys, ...companyKeys])];
  const term = normalize(q);
  const results = items.filter((item) =>
    (!kind || item.kind === kind) &&
    (!companyKeys.length || companyKeys.some(key => item.keys.includes(key))) &&
    (!following || item.keys.some((key) => keys.has(key))) &&
    (!term || searchText(item).includes(term)));
  return { total: results.length, rows: results.slice(offset, offset + PAGE_SIZE).map((item) => publicRow(item, reasons)) };
}

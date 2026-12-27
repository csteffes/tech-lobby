import { memberCompanyTies } from "@/lib/campaign-ties";
import { formatDay, legislatorById, votesForBill, type Bill } from "@/lib/congress";
import { fec } from "@/lib/fec";
import { billClients } from "@/lib/filing-bills";
import { isOutsideFirmFiling, registrantLabel } from "@/lib/firms";
import { electionMoney } from "@/lib/nonprofit-election";
import { periodLabel } from "@/lib/snapshot";

type Entry = { label: string; detail: string; url: string; source: string };
type Day = {
  date: string;
  congress: Entry[];
  campaign: Entry[];
  filings: { label: string; url: string }[];
};

/** Join only dated, reviewed records. Posting dates don't locate the lobbying itself in time. */
export function billTimeline(bill: Bill, clients = billClients(bill.slug)) {
  const days = new Map<string, Day>();
  function day(date: string | null) {
    const key = date?.slice(0, 10);
    if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return;
    if (!days.has(key)) days.set(key, { date: key, congress: [], campaign: [], filings: [] });
    return days.get(key)!;
  }

  const sponsor = legislatorById(bill.sponsor);
  const actionsUrl = bill.url + "/all-actions";
  day(bill.introduced)?.congress.push({
    label: bill.label + " introduced", detail: sponsor ? "Sponsored by " + sponsor.name : "",
    source: "Congress.gov", url: bill.url,
  });
  const law = bill.actions.find(action => /^Became Public Law/i.test(action.text));
  // Committee votes, voice votes and unanimous consent can lack a roll call.
  // Congress.gov often lists the same decision again without its action prefix.
  for (const action of bill.actions) {
    const committee = /^Ordered to be reported/i.test(action.text);
    if (!committee && (!/^(Passed\/agreed to|Failed of passage)/i.test(action.text) ||
      bill.votes.some(vote => vote.date === action.date))) continue;
    day(action.date)?.congress.push({
      label: committee ? "Committee action" : "Floor action", detail: action.text,
      source: "Congress.gov", url: actionsUrl,
    });
  }
  if (law) day(law.date)?.congress.push({
    label: "Became law", detail: law.text, source: "Congress.gov", url: actionsUrl,
  });

  // Congress.gov can repeat a roll call in multiple amendment actions. Prefer a
  // parsed roll call over a vote reference when both point to the same record.
  const votes = new Map<string, { date: string; label: string; detail: string }>();
  for (const vote of bill.votes) {
    if (vote.url && vote.date) votes.set(vote.url, {
      date: vote.date, label: vote.chamber + " vote " + vote.roll, detail: vote.question,
    });
  }
  for (const amendment of bill.amendments) {
    const source = { source: "Congress.gov", url: bill.url + "/amendments" };
    day(amendment.submitted)?.congress.push({
      label: amendment.number + " submitted", detail: amendment.purpose, ...source,
    });
    const recorded = amendment.votes.filter(vote => vote.url && vote.date);
    for (const vote of recorded) votes.set(vote.url, {
      date: vote.date, label: vote.chamber + " vote " + vote.roll + " · " + amendment.number,
      detail: amendment.purpose,
    });
    if (amendment.latest && !recorded.some(vote => vote.date === amendment.latestDate)) {
      day(amendment.latestDate)?.congress.push({
        label: amendment.number, detail: amendment.latest, ...source,
      });
    }
  }
  for (const vote of votesForBill(bill.slug)) {
    if (vote.url && vote.date) votes.set(vote.url, {
      date: vote.date, label: [vote.chamber + " vote " + vote.roll, vote.amendment].filter(Boolean).join(" · "),
      detail: vote.question + " · " + vote.result + " · " + vote.yes + " yes, " + vote.no + " no",
    });
  }
  for (const [url, vote] of votes) day(vote.date)?.congress.push({
    label: vote.label, detail: vote.detail, source: "Roll call", url,
  });

  for (const filings of clients.values()) {
    for (const filing of filings) {
      const filer = isOutsideFirmFiling(filing) ? registrantLabel(filing) : "In-house";
      day(filing.posted)?.filings.push({
        label: [filing.companyName, filer, periodLabel(filing.periodId)].join(" · "),
        url: filing.documentUrl,
      });
    }
  }

  // Match the sponsor by candidate IDs, independently of whether each donor
  // or its employer appears in the lobbying disclosures for this bill.
  for (const tie of sponsor ? memberCompanyTies(sponsor.id) : []) {
    for (const gift of tie.gifts) {
      const entry = day(gift.date);
      if (!entry) continue;
      const timing = bill.introduced && entry.date < bill.introduced ? " · Before introduction"
        : law && entry.date > law.date ? " · After enactment" : "";
      const pac = gift.kind === "PAC";
      entry.campaign.push({
        label: gift.donor + (pac ? " · Latest PAC entry" : " · Personal contribution") + timing,
        detail: (pac ? fec.cycle + " cycle total " : "") + electionMoney(gift.amount) + " · " + gift.detail,
        source: "FEC", url: gift.source,
      });
    }
  }
  return {
    sponsor: sponsor?.name,
    days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date))
      .map(row => ({ ...row, dateLabel: formatDay(row.date) })),
  };
}

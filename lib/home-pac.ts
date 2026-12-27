import { memberCompanyTies } from "@/lib/campaign-ties";
import { legislatorBySlug } from "@/lib/congress";
import { fec } from "@/lib/fec";
import { homeBills } from "@/lib/home-bills";

export function homePac() {
  const matches = homeBills("companies", Infinity).flatMap(bill => {
    if (!bill.sponsorSlug || !bill.lobbying.length) return [];
    const sponsor = legislatorBySlug(bill.sponsorSlug);
    if (!sponsor) return [];
    // Join on the sponsor's ID and the filing client. Co-leads, personal gifts
    // and endorsements are separate evidence on the bill page.
    const ties = memberCompanyTies(sponsor.id);
    return bill.lobbying.flatMap(firm => {
      const tie = ties.find(t => (t.company.profileSlug ?? t.company.slug) === firm.slug);
      if (!tie || tie.pac <= 0) return [];
      const latest = tie.gifts.filter(g => g.kind === "PAC")
        .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))[0];
      const report = firm.records[0]?.sources[0];
      if (!latest?.date || !report) return [];
      const pacTiming = bill.stage === "law" && bill.latestAction.date && latest.date > bill.latestAction.date
        ? "after enactment" : bill.introduced && latest.date < bill.introduced ? "before introduction" : null;
      return [{
        pair: {
          companySlug: firm.slug, companyName: firm.name,
          sponsorSlug: sponsor.slug, sponsorName: sponsor.name, sponsorParty: sponsor.party, sponsorState: sponsor.state,
          pacAmount: tie.pac, pacUrl: latest.source, pacLast: latest.date,
        },
        bill: {
          slug: bill.slug, label: bill.label, title: bill.title, pacTiming,
          quarterCount: firm.quarterCount, reportCount: firm.reportCount,
          reportUrl: report.url, reportLabel: report.label,
        },
      }];
    });
  });

  // Preserve homeBills order for equal activity. Never rank by contribution size.
  matches.sort((a, b) => b.bill.quarterCount - a.bill.quarterCount || b.bill.reportCount - a.bill.reportCount);
  // Each pair has one campaign total, even if the sponsor introduced several bills.
  type Match = typeof matches[number];
  const groups = new Map<string, Match["pair"] & { bills: Match["bill"][] }>();
  for (const { pair, bill } of matches) {
    const key = pair.companySlug + "/" + pair.sponsorSlug;
    const group = groups.get(key);
    if (group) group.bills.push(bill);
    else groups.set(key, { ...pair, bills: [bill] });
  }
  const pairs = [...groups.values()];
  const examples: typeof pairs = [];
  for (const row of pairs) {
    if (examples.some(e => e.companySlug === row.companySlug || e.sponsorSlug === row.sponsorSlug)) continue;
    examples.push(row);
    if (examples.length === 3) break;
  }
  return {
    billCount: new Set(matches.map(m => m.bill.slug)).size,
    pairCount: pairs.length,
    sponsorCount: new Set(pairs.map(m => m.sponsorSlug)).size,
    cycle: fec.cycle, retrievedAt: fec.retrievedAt, examples, pairs,
  };
}

import { billBySlug } from "@/lib/congress";
import { directoryCompanies, hasReportedAmount, matchesChamber, type Chamber } from "@/lib/directory";
import { filingBillSlugs } from "@/lib/filing-bills";
import { registrantLabel } from "@/lib/firms";
import { snapshot } from "@/lib/snapshot";
import type { TrendBoard } from "@/lib/trends";

export type TrendCompany = {
  slug: string;
  name: string;
  amount: number | null;
  basis: "expenses" | "income" | "mixed";
  delta: number | null;
  pct: number | null;
  rank: number | null;
  history: (number | null)[];
  bills: string[];
  priorBills: string[] | null;
  filings: {
    registrant: string;
    date: string;
    period: string;
    url: string;
    bills: string[];
    house: boolean;
    senate: boolean;
  }[];
};

/** Keep report evidence scoped to the contact filter. Dollar totals come from
 * the board, which already reconciles company expenses and outside fees. */
export function trendExplorer(board: TrendBoard, chamber: Chamber) {
  const companies = new Map(directoryCompanies(board.scope).map(company => [company.slug, company]));
  const current = new Set(board.currentPeriodIds);
  const prior = new Set(board.windowsComplete ? board.priorPeriodIds : []);
  const quarters = new Map(board.series.map(point => [
    point.periodId, { label: point.label, bills: new Set<string>() },
  ]));
  const bills: Record<string, { label: string; title: string }> = {};
  const filingsByCompany = new Map<string, TrendCompany["filings"]>();
  const priorByCompany = new Map<string, Set<string>>();

  // Historical counts must include organizations no longer in the current ranking.
  for (const filing of snapshot.filings) {
    const { companySlug, periodId } = filing;
    const quarter = quarters.get(periodId);
    if (!quarter || !companies.has(companySlug) || !matchesChamber(filing, chamber)) continue;
    const references = filingBillSlugs(filing).filter(slug => {
      const bill = billBySlug(slug);
      if (bill?.type !== "hr" && bill?.type !== "s") return false;
      quarter.bills.add(slug);
      if (current.has(periodId) || prior.has(periodId)) {
        bills[slug] ??= { label: bill.label, title: bill.title };
      }
      return true;
    });
    if (prior.has(periodId)) {
      const previous = priorByCompany.get(companySlug) ?? new Set<string>();
      for (const slug of references) previous.add(slug);
      priorByCompany.set(companySlug, previous);
    }
    if (!current.has(periodId)) continue;
    const filings = filingsByCompany.get(companySlug) ?? [];
    filings.push({
      registrant: registrantLabel(filing),
      date: filing.posted?.slice(0, 10) ?? "",
      period: quarter.label,
      url: filing.documentUrl,
      bills: references,
      house: filing.lobbiedHouse,
      senate: filing.lobbiedSenate,
    });
    filingsByCompany.set(companySlug, filings);
  }

  const ranked = [...board.movers].sort((a, b) =>
    Number(b.reported) - Number(a.reported) || b.amount - a.amount || a.name.localeCompare(b.name));
  const rows = ranked.map((row, index): TrendCompany => {
    const { slug, name, amount, reported, delta, pct } = row;
    const { byPeriod } = companies.get(slug)!;
    const selected = board.currentPeriodIds.filter(id => byPeriod[id] && matchesChamber(byPeriod[id], chamber));
    const disclosed = selected.filter(id => hasReportedAmount(slug, id));
    // A multi-quarter total can span two methods. Keep the line on the latest
    // disclosed basis so a change of method can't appear as a spending jump.
    const reference = byPeriod[disclosed.at(-1) ?? selected.at(-1)!];
    const mixed = disclosed.some(id => byPeriod[id].basis !== reference.basis);
    const history = board.series.map(({ periodId }) => {
      const entry = byPeriod[periodId];
      return entry && matchesChamber(entry, chamber) && hasReportedAmount(slug, periodId)
        && entry.basis === reference.basis && Boolean(entry.fullQuarter) === Boolean(reference.fullQuarter)
        ? entry.amount : null;
    });
    const filings = filingsByCompany.get(slug) ?? [];
    filings.sort((a, b) => b.date.localeCompare(a.date) || a.registrant.localeCompare(b.registrant));
    const previous = priorByCompany.get(slug);
    return {
      slug, name, amount: reported ? amount : null, basis: mixed ? "mixed" : reference.basis,
      delta, pct, rank: reported ? index + 1 : null, history, filings,
      bills: [...new Set(filings.flatMap(filing => filing.bills))],
      priorBills: previous ? [...previous] : null,
    };
  });

  const count = (ids: string[]) => new Set(ids.flatMap(id => [...quarters.get(id)!.bills])).size;
  return {
    rows, bills,
    periods: [...quarters].map(([id, quarter]) => ({ id, label: quarter.label, bills: quarter.bills.size })),
    billCount: count(board.currentPeriodIds),
    priorBillCount: board.windowsComplete ? count(board.priorPeriodIds) : null,
  };
}

export type TrendExplorer = ReturnType<typeof trendExplorer>;

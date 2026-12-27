import { bills } from "@/lib/congress";
import { quarterOverview } from "@/lib/developments";
import { directoryPeriods } from "@/lib/directory";
import { homeBill, type HomeBill } from "@/lib/home-bills";
import { homeSpending, type HomeSpender } from "@/lib/home-spending";

// Contrast dollars with breadth only when the filings support both statements.
// Counts are distinct chamber-specific bill numbers, excluding resolutions.
export function spendingContrast(leaders: HomeSpender[]) {
  const [first, ...others] = leaders;
  if (!first?.expensesOnly || !first.amount) return null;
  const peer = others.filter(row => row.expensesOnly && row.amount && row.amount < first.amount!
    && row.bills > first.bills && row.bills === row.measures)
    .sort((a, b) => b.bills - a.bills)[0];
  if (!peer?.amount || first.bills !== first.measures) return null;
  return { first, peer, ratio: first.amount / peer.amount };
}

export function homeRanking() {
  const overview = quarterOverview(undefined, "tech-company");
  const data = homeSpending(overview);
  const periods = directoryPeriods(overview.period, overview.window);
  const leaders = data.leaders.filter(row => row.amount !== null);
  return {
    leaders, periods, prior: data.periods.at(-2), range: overview.range ?? periods[0].label,
    contrast: spendingContrast(leaders),
    filters: { period: overview.period, window: overview.window, chamber: "congress" },
  };
}
export type Ranking = ReturnType<typeof homeRanking>;

// Compare only direct, accepted lobbying records. Sponsor contributions,
// public statements and relationships through a nonprofit are separate evidence.
export function compareBills(house: HomeBill, senate: HomeBill) {
  const houseIds = new Set(house.lobbying.map(c => c.slug));
  const senateIds = new Set(senate.lobbying.map(c => c.slug));
  const alphabetize = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  const both = house.lobbying.filter(c => senateIds.has(c.slug)).sort(alphabetize);
  const houseOnly = house.lobbying.filter(c => !senateIds.has(c.slug)).sort(alphabetize);
  const senateOnly = senate.lobbying.filter(c => !houseIds.has(c.slug)).sort(alphabetize);
  return { house, senate, both, houseOnly, senateOnly, total: both.length + houseOnly.length + senateOnly.length };
}

// Recompute from each snapshot. Identical titles alone are insufficient to
// treat two bills as versions of the same proposal. Require a Congress link too.
export function featuredOverlap() {
  const pairs = bills.flatMap(bill => {
    if (bill.type !== "hr") return [];
    const house = homeBill(bill.slug);
    if (!house?.companyCount) return [];
    return bill.related.flatMap(({ slug, relation }) => {
      if (relation !== "Related bill" && relation !== "Identical bill") return [];
      const senate = homeBill(slug);
      if (!/^s\d+$/.test(slug) || !senate?.companyCount || senate.title !== house.title) return [];
      return [compareBills(house, senate)];
    });
  });
  return pairs.filter(pair => pair.both.length >= 2)
    .sort((a, b) => b.both.length - a.both.length || b.total - a.total ||
      a.house.slug.localeCompare(b.house.slug))[0];
}

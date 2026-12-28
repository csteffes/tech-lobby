import { bills } from "@/lib/congress";
import { quarterOverview } from "@/lib/developments";
import { directoryPeriods } from "@/lib/directory";
import { formatRankedMoney } from "@/lib/format";
import { homeBill, type HomeBill } from "@/lib/home-bills";
import { homeSpending, type HomeSpender } from "@/lib/home-spending";
import { periodLabel } from "@/lib/snapshot";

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

function ordinal(rank: number) {
  const teen = rank % 100 >= 11 && rank % 100 <= 13;
  return rank + (teen ? "th" : ["th", "st", "nd", "rd"][rank % 10] ?? "th");
}

function quarterInsight(row: HomeSpender, prior?: HomeSpender) {
  const { rank, bills, delta } = row;
  const named = "named " + bills + (bills === 1 ? " tracked bill" : " tracked bills");
  if (!rank || !prior?.rank || delta === null) return named + " in its filings.";
  const dollars = formatRankedMoney(Math.abs(delta));
  const change = delta > 0 ? "up " + dollars : delta < 0 ? "down " + dollars : "unchanged";
  if (rank === 1 && prior.rank === 1 && delta < 0) {
    return "stayed in first place despite a " + dollars + " drop.";
  }
  if (prior.rank !== rank) {
    const moved = prior.rank > rank ? "climbed" : "fell";
    const shift = moved + " from " + ordinal(prior.rank) + " to " + ordinal(rank);
    if (prior.rank > rank && delta < 0) return shift + " despite a " + dollars + " drop.";
    if (prior.rank < rank && delta > 0) return shift + " despite a " + dollars + " increase.";
    return shift + ", " + (delta ? change : "with spending unchanged") + ".";
  }
  if (bills !== prior.bills) {
    const direction = bills > prior.bills ? "up" : "down";
    const contrast = (bills - prior.bills) * delta < 0
      ? " as spending " + (delta < 0 ? "fell " : "rose ") + dollars : "";
    return named + ", " + direction + " from " + prior.bills + contrast + ".";
  }
  return "ranked " + ordinal(rank) + " again, with spending " + change + ".";
}

export function homeQuarter() {
  const overview = quarterOverview(undefined, "tech-company", "quarter");
  const { period, prior, count } = overview;
  const leaders = overview.rows.filter(row => row.reported && row.amount > 0).slice(0, 8);
  const current = homeSpending({ ...overview, leaders }).leaders;
  // Keep the prior directory ranks, including companies outside its top eight.
  const previous = prior ? quarterOverview(prior, "tech-company", "quarter") : null;
  const before = previous ? homeSpending({
    ...previous, leaders: previous.rows.filter(row => leaders.some(leader => leader.slug === row.slug)),
  }).leaders : [];
  const tiles = current.map(row => ({
    slug: row.slug, name: row.name, amount: row.amount!, pct: row.pct,
    insight: quarterInsight(row, before.find(item => item.slug === row.slug)),
  }));
  const biggestGain = current.filter(row => (row.delta ?? 0) > 0).sort((a, b) => b.delta! - a.delta!)[0];
  return {
    count, contrast: spendingContrast(current),
    filters: { period, window: overview.window, chamber: "congress" },
    heatmap: {
      tiles, selected: biggestGain?.slug ?? tiles[0]?.slug,
      period, label: periodLabel(period), prior: prior ? periodLabel(prior) : null,
    },
  };
}

export type HomeQuarter = ReturnType<typeof homeQuarter>;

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

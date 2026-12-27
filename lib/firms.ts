import { firmDisplayName } from "@/lib/firm-name";
import { filingBillSlugs } from "@/lib/filing-bills";
import { companySlugForEntity, evidence, orgHref, orgName, type Objective } from "@/lib/evidence";
import type { Filing, OrgType } from "@/lib/format";
import {
  directoryFilters,
  directoryPeriods,
  matchesChamber,
  type DirectoryFilters,
  type DirectoryParams,
  type DirectoryScope,
} from "@/lib/directory";
import { withQuery } from "@/lib/query";
import { matchesScope, previousPeriodId, snapshot } from "@/lib/snapshot";

export { companySlugForEntity };

export type FirmClient = {
  slug: string;
  name: string;
  orgType: OrgType;
  income: number | null;
  filingCount: number;
  latestIncome: number | null;
  periods: number;
};

export type FirmPeriod = {
  income: number | null;
  filingCount: number;
  clientCount: number;
};

export type FirmProfile = {
  slug: string;
  registrantName: string;
  name: string;
  income: number | null;
  latestIncome: number | null;
  unreportedCount: number;
  filingCount: number;
  clientCount: number;
  latestClientCount: number;
  priorClientCount: number;
  retainedClients: number;
  lobbiedHouse: boolean;
  lobbiedSenate: boolean;
  quarters: number;
  byPeriod: Record<string, FirmPeriod>;
  clients: FirmClient[];
  bills: string[];
};

export function firmSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function isOutsideFirmFiling(filing: Filing): boolean {
  if (filing.selfFiled) return false;
  // Some self-reports (including Virtualitics and Zebra) have selfFiled=false.
  // Check both parties first. A distinct outside filer can report expenses
  // instead of fees, so financial fields are only a fallback for older records.
  const key = (name: string) => firmSlug(name).replaceAll("-", "");
  const firm = key(filing.registrantName);
  if (!firm || firm === key(filing.clientName)) return false;
  return filing.selfFiled === false || filing.amountKind !== "expenses";
}

// A firm can also file for itself. Keep its label consistent in both roles
// without applying the firm formatter to unrelated in-house registrants.
const registeredFirms = new Set(snapshot.filings.filter(isOutsideFirmFiling).map(row => row.registrantName.trim()));

export function registrantLabel(filing: Filing) {
  const raw = filing.registrantName.trim();
  return registeredFirms.has(raw) ? firmDisplayName(raw) : filing.registrantName;
}

type FirmWindow = Pick<DirectoryFilters, "period" | "window" | "chamber">;

/** Unfiltered data lookups need the full history, including firms with no recent filings. */
export function firmFilters(params: DirectoryParams) {
  const { scope, period, chamber, window } = directoryFilters({
    scope: params.scope ?? "all",
    period: params.period,
    chamber: params.chamber ?? "any",
    window: params.window ?? (params.period ? "quarter" : "all"),
  });
  return { scope, period, chamber, window };
}

function firmFilings(scope: DirectoryScope, selection: FirmWindow): Filing[] {
  const periods = new Set(directoryPeriods(selection.period, selection.window).map((period) => period.id));
  return snapshot.filings.filter((filing) =>
    periods.has(filing.periodId) &&
    matchesChamber(filing, selection.chamber) &&
    (scope === "tech-association" ? filing.orgType === scope : matchesScope(filing.orgType, scope)) &&
    isOutsideFirmFiling(filing),
  );
}

export function firmsForScope(scope: DirectoryScope, selection: FirmWindow = firmFilters({})): FirmProfile[] {
  const latest = selection.period;
  const prior = previousPeriodId(latest);
  const previousClients = new Map<string, Set<string>>();
  if (prior && selection.window === "quarter") {
    for (const filing of firmFilings(scope, { ...selection, period: prior })) {
      const name = filing.registrantName.trim() || "Unknown firm";
      const set = previousClients.get(name) ?? new Set<string>();
      set.add(filing.companySlug);
      previousClients.set(name, set);
    }
  }
  const grouped = new Map<string, Filing[]>();

  for (const filing of firmFilings(scope, selection)) {
    const name = filing.registrantName.trim() || "Unknown firm";
    const list = grouped.get(name);
    if (list) list.push(filing);
    else grouped.set(name, [filing]);
  }

  const firms: FirmProfile[] = [];
  for (const [name, filings] of grouped) {
    const clients = new Map<string, FirmClient & { periodIds: Set<string> }>();
    const byPeriod: Record<string, FirmPeriod> = {};
    const periodClients = new Map<string, Set<string>>();
    const bills = new Set<string>();
    let income: number | null = null;
    let unreportedCount = 0;
    let lobbiedHouse = false;
    let lobbiedSenate = false;

    for (const filing of filings) {
      const amount = filing.amountKind === "income" ? filing.amount : null;
      if (amount == null) unreportedCount += 1;
      else income = (income ?? 0) + amount;
      lobbiedHouse = lobbiedHouse || filing.lobbiedHouse;
      lobbiedSenate = lobbiedSenate || filing.lobbiedSenate;
      for (const bill of filingBillSlugs(filing)) bills.add(bill);

      const period = byPeriod[filing.periodId] ?? { income: null, filingCount: 0, clientCount: 0 };
      if (amount != null) period.income = (period.income ?? 0) + amount;
      period.filingCount += 1;
      byPeriod[filing.periodId] = period;

      const seen = periodClients.get(filing.periodId) ?? new Set<string>();
      seen.add(filing.companySlug);
      periodClients.set(filing.periodId, seen);

      const client = clients.get(filing.companySlug) ?? {
        slug: filing.companySlug,
        name: filing.companyName,
        orgType: filing.orgType,
        income: null,
        filingCount: 0,
        latestIncome: null,
        periods: 0,
        periodIds: new Set<string>(),
      };
      if (amount != null) client.income = (client.income ?? 0) + amount;
      client.filingCount += 1;
      if (filing.periodId === latest && amount != null) client.latestIncome = (client.latestIncome ?? 0) + amount;
      client.periodIds.add(filing.periodId);
      clients.set(filing.companySlug, client);
    }

    for (const [periodId, set] of periodClients) {
      const period = byPeriod[periodId];
      if (period) period.clientCount = set.size;
    }

    const latestClients = periodClients.get(latest) ?? new Set<string>();
    const priorClients = prior ? periodClients.get(prior) ?? previousClients.get(name) ?? new Set<string>() : new Set<string>();
    let retained = 0;
    for (const slug of priorClients) {
      if (latestClients.has(slug)) retained += 1;
    }

    firms.push({
      slug: firmSlug(name),
      registrantName: name,
      name: firmDisplayName(name),
      income,
      latestIncome: byPeriod[latest]?.income ?? null,
      unreportedCount,
      filingCount: filings.length,
      clientCount: clients.size,
      latestClientCount: latestClients.size,
      priorClientCount: priorClients.size,
      retainedClients: retained,
      lobbiedHouse,
      lobbiedSenate,
      quarters: Object.keys(byPeriod).length,
      byPeriod,
      clients: [...clients.values()]
        .map(({ periodIds, ...client }) => ({ ...client, periods: periodIds.size }))
        .sort((a, b) => (b.income ?? -1) - (a.income ?? -1) || b.filingCount - a.filingCount || a.name.localeCompare(b.name)),
      bills: [...bills].sort(),
    });
  }

  return firms.sort(
    (a, b) => (b.income ?? -1) - (a.income ?? -1) || b.filingCount - a.filingCount || a.name.localeCompare(b.name),
  );
}

export function firmBySlug(slug: string, scope: DirectoryScope = "all", selection?: FirmWindow): FirmProfile | undefined {
  return firmsForScope(scope, selection).find((firm) => firm.slug === slug);
}

export function filingsForFirm(registrantName: string, scope: DirectoryScope = "all", selection: FirmWindow = firmFilters({})): Filing[] {
  return firmFilings(scope, selection)
    .filter((filing) => filing.registrantName.trim() === registrantName)
    .sort((a, b) => (b.posted ?? "").localeCompare(a.posted ?? ""));
}

export type FirmObjective = {
  objective: Objective;
  requesterName: string;
  requesterHref: string | null;
  represented: { slug: string; name: string; role: "requester" | "supporter" }[];
};

export function objectivesForFirm(firm: FirmProfile): FirmObjective[] {
  const clients = new Map(firm.clients.map((client) => [client.slug, client.name]));
  const rows: FirmObjective[] = [];

  for (const objective of evidence.objectives) {
    const represented: FirmObjective["represented"] = [];
    const requesterSlug = companySlugForEntity(objective.entity);
    if (requesterSlug && clients.has(requesterSlug)) {
      represented.push({
        slug: requesterSlug,
        name: clients.get(requesterSlug) ?? requesterSlug,
        role: "requester",
      });
    }
    for (const supporter of objective.supporters) {
      const slug = companySlugForEntity(supporter);
      if (!slug || !clients.has(slug) || represented.some((item) => item.slug === slug)) continue;
      represented.push({ slug, name: clients.get(slug) ?? slug, role: "supporter" });
    }
    if (represented.length === 0) continue;
    rows.push({
      objective,
      requesterName: orgName(objective.entity),
      requesterHref: orgHref(objective.entity),
      represented,
    });
  }

  return rows.sort((a, b) => b.objective.date.localeCompare(a.objective.date));
}

export function firmHref(name: string, filters: DirectoryParams = {}): string {
  return withQuery(`/firms/${firmSlug(name)}`, filters);
}

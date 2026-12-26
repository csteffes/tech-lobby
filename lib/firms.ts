import filingBillsJson from "@/data/firm-filing-bills.json";
import { evidence, orgHref, orgName, type Objective } from "@/lib/evidence";
import type { Filing, OrgType, ScopeId } from "@/lib/format";
import { companyBySlug, matchesScope, previousPeriodId, snapshot } from "@/lib/snapshot";

const filingBills = filingBillsJson as Record<string, string[]>;

/** Evidence entity slugs that differ from the lobbying-profile slug. */
const ENTITY_COMPANY: Record<string, string> = {
  a16z: "a16z-andreessen-horowitz",
  iti: "information-technology-industry-council-iti",
  sia: "semiconductor-industry-association-sia",
  palantir: "palantir-technologies",
};

export type FirmClient = {
  slug: string;
  name: string;
  orgType: OrgType;
  income: number;
  filingCount: number;
  latestIncome: number;
  periods: number;
};

export type FirmPeriod = {
  income: number;
  filingCount: number;
  clientCount: number;
};

export type FirmProfile = {
  slug: string;
  name: string;
  income: number;
  latestIncome: number;
  priorIncome: number;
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

export function companySlugForEntity(entity: string): string | null {
  if (companyBySlug(entity)) return entity;
  const mapped = ENTITY_COMPANY[entity];
  return mapped && companyBySlug(mapped) ? mapped : null;
}

function isOutsideFirmFiling(filing: Filing): boolean {
  if (filing.amountKind === "expenses") return false;
  if (filing.amountKind === "income") return true;
  return filing.registrantName.trim().toUpperCase() !== filing.clientName.trim().toUpperCase();
}

function firmFilings(scope: ScopeId): Filing[] {
  return snapshot.filings.filter(
    (filing) => isOutsideFirmFiling(filing) && matchesScope(filing.orgType, scope),
  );
}

export function firmsForScope(scope: ScopeId): FirmProfile[] {
  const latest = snapshot.latestPeriodId;
  const prior = previousPeriodId(latest);
  const grouped = new Map<string, Filing[]>();

  for (const filing of firmFilings(scope)) {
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
    let income = 0;
    let lobbiedHouse = false;
    let lobbiedSenate = false;

    for (const filing of filings) {
      const amount = filing.amountKind === "income" ? filing.amount ?? 0 : 0;
      income += amount;
      lobbiedHouse = lobbiedHouse || filing.lobbiedHouse;
      lobbiedSenate = lobbiedSenate || filing.lobbiedSenate;
      for (const bill of filingBills[filing.uuid] ?? []) bills.add(bill);

      const period = byPeriod[filing.periodId] ?? { income: 0, filingCount: 0, clientCount: 0 };
      period.income += amount;
      period.filingCount += 1;
      byPeriod[filing.periodId] = period;

      const seen = periodClients.get(filing.periodId) ?? new Set<string>();
      seen.add(filing.companySlug);
      periodClients.set(filing.periodId, seen);

      const client = clients.get(filing.companySlug) ?? {
        slug: filing.companySlug,
        name: filing.companyName,
        orgType: filing.orgType,
        income: 0,
        filingCount: 0,
        latestIncome: 0,
        periods: 0,
        periodIds: new Set<string>(),
      };
      client.income += amount;
      client.filingCount += 1;
      if (filing.periodId === latest) client.latestIncome += amount;
      client.periodIds.add(filing.periodId);
      clients.set(filing.companySlug, client);
    }

    for (const [periodId, set] of periodClients) {
      const period = byPeriod[periodId];
      if (period) period.clientCount = set.size;
    }

    const latestClients = periodClients.get(latest) ?? new Set<string>();
    const priorClients = prior ? periodClients.get(prior) ?? new Set<string>() : new Set<string>();
    let retained = 0;
    for (const slug of priorClients) {
      if (latestClients.has(slug)) retained += 1;
    }

    firms.push({
      slug: firmSlug(name),
      name,
      income,
      latestIncome: byPeriod[latest]?.income ?? 0,
      priorIncome: prior ? byPeriod[prior]?.income ?? 0 : 0,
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
        .sort((a, b) => b.income - a.income || b.filingCount - a.filingCount || a.name.localeCompare(b.name)),
      bills: [...bills].sort(),
    });
  }

  return firms.sort(
    (a, b) => b.income - a.income || b.filingCount - a.filingCount || a.name.localeCompare(b.name),
  );
}

export function firmBySlug(slug: string, scope: ScopeId = "all"): FirmProfile | undefined {
  return firmsForScope(scope).find((firm) => firm.slug === slug);
}

export function filingsForFirm(name: string, scope: ScopeId = "all"): Filing[] {
  return firmFilings(scope)
    .filter((filing) => filing.registrantName.trim() === name)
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

export function firmHref(name: string): string {
  return `/firms/${firmSlug(name)}`;
}

import type { LobbyingMapData, MapReport } from "@/lib/lobbying-map-types";

// Small integer indexes keep the source URLs, companies, firms, and time
// periods in one place: the map. Null means no activity breakdown was retrieved.
export type ResearchReport = [
  people: number[] | null, issues: number[], bills: number[], covered: number[],
  namesWithoutId: number[], excerptsByIssue: number[],
];
type ContextRecord = { from: number; date: string; label: string; text: string; url: string };
export type CompanyContext = {
  positions: ContextRecord[];
  moves: ContextRecord[];
  employees?: { amount: number; count: number };
  pac?: { url: string; gifts: number };
  compare?: string;
};

export type NetworkResearchData = {
  people: { name: string; id: number | null }[];
  roles: [person: number, position: string][];
  issues: string[];
  excerpts: string[];
  bills: { slug: string; label: string; title: string }[];
  reports: ResearchReport[][];
  context: Record<string, CompanyContext>;
  cycle: number;
};

export type ResearchSelection = {
  data: LobbyingMapData;
  research: NetworkResearchData;
  quarter: number;
  firm?: string;
  companies: string[];
};

export type EvidenceRef = {
  firm: string;
  company: string;
  report: MapReport;
  row: ResearchReport;
};
export type ResearchMatch = { index: number; refs: EvidenceRef[] };

export function nameOnly({ refs, index }: ResearchMatch) {
  return refs.some((ref) => ref.row[4].includes(index));
}

export function coveredRole(research: NetworkResearchData, ref: EvidenceRef, index: number) {
  const role = ref.row[3].find((id) => research.roles[id][0] === index);
  return role === undefined ? null : research.roles[role][1];
}

function uniqueClients(refs: EvidenceRef[]) {
  return new Set(refs.map((ref) => ref.company)).size;
}

// Compare two clients strictly within one registrant and one reporting
// quarter. Matching names at unrelated firms or in different quarters do
// not establish a shared engagement, even in the four-quarter view.
export function selectNetworkResearch({ data, research, quarter, firm, companies }: ResearchSelection) {
  const selected = new Set(companies);
  const firms = new Map(data.firms.map((f) => [f.slug, f.shortName]));
  const clients = new Map(data.companies.map((c) => [c.slug, c.shortName]));
  const groups = new Map<string, EvidenceRef[]>();
  data.links.forEach((edge, i) => {
    if (firm && edge.firm !== firm) return;
    if (selected.size && !selected.has(edge.company)) return;
    if (!selected.size && !firm) return;
    edge.reports.forEach((report, j) => {
      if (quarter >= 0 && report.quarter !== quarter) return;
      const key = edge.firm + "/" + report.quarter;
      const group = groups.get(key) ?? [];
      group.push({ firm: edge.firm, company: edge.company, report, row: research.reports[i][j] });
      groups.set(key, group);
    });
  });

  const pair = selected.size === 2;
  const eligible = [...groups.values()].filter((refs) => !pair || uniqueClients(refs) === 2);
  const reports = eligible.flat();
  const companySet = selected.size ? selected : new Set(reports.map((ref) => ref.company));
  const context = [...companySet].flatMap((slug) => {
    const entry = research.context[slug];
    if (!entry) return [];
    const available = (record: ContextRecord) => record.from <= (quarter < 0 ? 3 : quarter);
    return [{
      ...entry, slug, name: clients.get(slug) ?? slug,
      position: entry.positions.find(available), moves: entry.moves.filter(available),
    }];
  }).sort((a, b) => a.name.localeCompare(b.name, "en"));

  function matches(field: 0 | 1 | 2) {
    const all = new Map<number, EvidenceRef[]>();
    for (const refs of eligible) {
      const sameQuarter = new Map<number, EvidenceRef[]>();
      for (const ref of refs) {
        for (const index of ref.row[field] ?? []) {
          const rows = sameQuarter.get(index) ?? [];
          rows.push(ref);
          sameQuarter.set(index, rows);
        }
      }
      for (const [index, rows] of sameQuarter) {
        if (pair && uniqueClients(rows) !== 2) continue;
        const result = all.get(index) ?? [];
        result.push(...rows);
        all.set(index, result);
      }
    }
    return [...all].map(([index, refs]) => ({
      index,
      refs: refs.sort((a, b) => b.report.quarter - a.report.quarter ||
        a.firm.localeCompare(b.firm, "en") || a.company.localeCompare(b.company, "en")),
    })).sort((a, b) => uniqueClients(b.refs) - uniqueClients(a.refs) || b.refs.length - a.refs.length || a.index - b.index);
  }

  const people = matches(0);
  return {
    clients, firms, pair, reports, context,
    reviewed: reports.filter((ref) => ref.row[0] !== null).length,
    people, issues: matches(1), bills: matches(2),
  };
}

export type ResearchView = ReturnType<typeof selectNetworkResearch>;

import type { Issue, Position } from "@/lib/evidence";
import { priorityCompanySlugs } from "@/lib/company-priority";

export const defaultOrganizations = [...priorityCompanySlugs, "microsoft", "google", "meta-platforms"];
export type ComparisonOrg = { slug: string; name: string; count: number; logo: string; href: string | null; company: boolean };
export type ComparisonFilter = "all" | "differences" | "direct";

type Question = [title: string, question: string, sameProposal?: true];

// A topic may span jurisdictions or different kinds of testing. Only positions
// on a shared proposal can establish a direct disagreement.
const questions: Record<string, Question> = {
  "gain-ai-act": ["GAIN AI Act", "Should U.S. buyers get first access to advanced AI chips?", true],
  "independent-audits": ["Independent audits", "Should frontier AI labs face mandatory independent audits?"],
  privacy: ["Federal privacy rules", "Should the U.S. set national privacy rules?"],
  "ai-diffusion-rule": ["AI Diffusion Rule", "Should the U.S. restrict access to AI chips under the AI Diffusion Rule?", true],
  "h200-licenses": ["H200 export licenses", "Should vetted customers in China be able to buy NVIDIA H200 chips?"],
  "mi308-licenses": ["MI308 export licenses", "Should the U.S. allow sales of AMD MI308 chips to China?"],
  "chip-security-act": ["Chip Security Act", "Should the government require tracking technology in advanced chips?", true],
  "remote-access-security-act": ["Remote Access Security Act", "Should U.S. chip controls also cover remote access?", true],
  "chip-security-package": ["Three chip control bills", "Should Congress pass the MATCH, AI OVERWATCH and Chip Security acts?", true],
  "california-sb-1047": ["California SB 1047", "Should California have adopted SB 1047’s frontier AI safety rules?", true],
  "california-sb-53": ["California SB 53", "Should California require developers to disclose how they manage frontier AI risks under SB 53?", true],
  "illinois-sb-315": ["Illinois SB 315", "Should Illinois adopt the AI accountability rules in SB 315?", true],
  "new-york-raise-act": ["New York RAISE Act", "Should New York require frontier developers to follow the RAISE Act’s safety rules?", true],
  "state-ai-moratorium": ["State AI moratorium", "Should Congress have paused state AI rules in its 2025 budget bill?", true],
  "frontier-act": ["FRONTIER Act", "Should the FRONTIER Act override state rules on catastrophic AI risks?", true],
  "guard-act": ["GUARD Act", "Should Congress adopt the GUARD Act’s rules for AI chatbots?", true],
  "chatbot-act": ["CHATBOT Act", "Should Congress adopt the CHATBOT Act’s protections for minors?", true],
  "kids-online-safety-act": ["Kids Online Safety Act", "Should Congress pass the Kids Online Safety Act?", true],
  preemption: ["Federal preemption", "Should federal AI rules override state laws?"],
  "open-source": ["Open-source AI", "Should open-weight models be free of special restrictions?"],
  "safety-requirements": ["AI safety requirements", "Should frontier developers face binding safety or transparency duties?"],
  licensing: ["Model licensing", "Should powerful models need government approval?"],
  "compute-thresholds": ["Compute thresholds", "Should training compute determine which models face regulation?"],
  "export-controls": ["Chip export controls", "Should the U.S. keep or tighten limits on exporting advanced chips?"],
  copyright: ["Copyright and training", "Should AI developers be able to train on copyrighted works without permission or payment?"],
  liability: ["AI liability", "Should developers be legally responsible for harm caused by their models?"],
  "startup-procurement": ["AI procurement from startups", "Should agencies make it easier to buy AI from startups?"],
  "open-research": ["Open AI research", "Should the government invest in open AI research infrastructure?"],
  "sector-governance": ["Sector-specific rules", "Should AI rules depend on the sector and use case?"],
  procurement: ["Federal procurement", "Should federal agencies adopt commercial AI faster?"],
  defense: ["Military use", "Should AI companies supply models for military use?"],
  "data-centers": ["Data centers", "Should governments speed up permits for AI data centers?"],
  energy: ["Power and infrastructure", "Should the U.S. expand electricity supply and grid access for AI?"],
  antitrust: ["Antitrust", "Should competition regulators act against concentration in AI?"],
  "evaluation-auditing": ["Model evaluations", "Should advanced models face mandatory independent testing?"],
  "kids-safety": ["Kids and chatbots", "Should the law set safety rules for minors using AI chatbots?"],
};

const stanceLabels = {
  support: "Supported",
  oppose: "Opposed",
  conditional: "Conditional",
  mixed: "Mixed",
  "no-position": "None stated",
};

export function positionLabel(position: Position) {
  return position.label || stanceLabels[position.stance];
}

export function sourceType(position: Position, company = false): string {
  if (position.sourceType) return position.sourceType;
  const source = position.sources[0];
  if (position.confidence === "reported" || source.kind === "news") return "Reporting";
  if (/testimony|hearing/i.test(source.title)) return "Testimony";
  if (/\b(RFI|RFC|NOI)\b|comments on the AI Diffusion/i.test(source.title + " " + position.target)) return "Public comment";
  if (/letter/i.test(source.title)) return "Letter";
  if (/form 8-k/i.test(source.title)) return "SEC filing";
  if (/white paper|governance in america/i.test(source.title)) return "Company paper";
  return company ? "Company statement" : "Public statement";
}

export function positionDate(date: string) {
  if (!date || date === "unknown") return "Undated";
  const [year, month, day] = date.split("-");
  if (!month) return year;
  const name = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(month) - 1];
  return day ? `${name} ${Number(day)}, ${year}` : `${name} ${year}`;
}

export type ComparisonCell = { org: ComparisonOrg; position: Position; history: Position[] };
export type ComparisonRow = {
  id: string;
  title: string;
  question: string;
  cells: ComparisonCell[];
  missing: ComparisonOrg[];
  kind: "Direct disagreement" | "Different approaches" | "Common ground" | "Limited evidence" | "Conditional positions" | "Mixed positions";
};

export function selectedOrganizations(orgs: ComparisonOrg[], value: string | null) {
  const slugs = value === null ? defaultOrganizations : value.split(",");
  const lookup = new Map(orgs.map((o) => [o.slug, o]));
  return [...new Set(slugs)].flatMap((s) => lookup.get(s) ?? []);
}

export function comparisonRows(
  issues: Issue[], positions: Position[], selected: ComparisonOrg[], filter: ComparisonFilter,
): ComparisonRow[] {
  const rows: ComparisonRow[] = [];
  const selectedSlugs = new Set(selected.map((o) => o.slug));
  for (const issue of issues) {
    const groups = new Map<string, Map<string, Position[]>>([[issue.slug, new Map()]]);
    for (const p of positions) {
      if (p.issue !== issue.slug || p.stance === "no-position" || !selectedSlugs.has(p.entity)) continue;
      const key = p.proposal ?? p.issue;
      const group = groups.get(key) ?? new Map<string, Position[]>();
      const history = group.get(p.entity) ?? [];
      history.push(p);
      group.set(p.entity, history);
      groups.set(key, group);
    }
    for (const [id, group] of groups) {
      if (!group.size && groups.size > 1) continue;
      const [title, question, sameProposal] = questions[id] ?? [issue.name, issue.proposition];
      const cells: ComparisonCell[] = [];
      const missing: ComparisonOrg[] = [];
      for (const org of selected) {
        const entries = group.get(org.slug);
        if (!entries) {
          missing.push(org);
          continue;
        }
        const [position, ...history] = entries.sort((a, b) => b.date.localeCompare(a.date));
        cells.push({ org, position, history });
      }
      const stances = new Set(cells.map(({ position }) => position.stance));
      const support = cells.find((c) => c.position.stance === "support");
      const oppose = cells.find((c) => c.position.stance === "oppose");
      const direct = sameProposal && support && oppose;
      const differs = stances.size > 1 || new Set(cells.map(({ position }) => positionLabel(position))).size > 1;
      if ((filter === "direct" && !direct) || (filter === "differences" && !differs)) continue;
      let kind: ComparisonRow["kind"];
      if (direct) kind = "Direct disagreement";
      else if (differs) kind = "Different approaches";
      else if (cells.length < 2) kind = "Limited evidence";
      else if (stances.has("conditional")) kind = "Conditional positions";
      else if (stances.has("mixed")) kind = "Mixed positions";
      else kind = "Common ground";
      // Keep the opposing sides together, even when other selections come first.
      const paired = direct ? [support, oppose, ...cells.filter((c) => c !== support && c !== oppose)] : cells;
      rows.push({ id, title, question, cells: paired, missing, kind });
    }
  }
  function priority(row: ComparisonRow) {
    const featured = ["gain-ai-act", "independent-audits", "privacy"].indexOf(row.id);
    if (featured >= 0) return featured;
    return row.kind === "Direct disagreement" ? 3 : row.kind === "Different approaches" ? 4 : 5;
  }
  return rows.sort((a, b) => priority(a) - priority(b));
}

type Params = Pick<URLSearchParams, "get">;

/** Read old issue/organization links and shared links into a single view state. */
export function comparisonState(
  params: Params, orgs: ComparisonOrg[], issues: Issue[], positions: Position[],
) {
  const selected = selectedOrganizations(orgs, params.get("orgs"));
  const issue = params.get("issue");
  const issueList = params.get("issues")?.split(",");
  const topics = issues.filter((i) => (!issue || issue === i.slug) && (!issueList || issueList.includes(i.slug)));
  const scoped = Boolean(issue || issueList);
  const filterValue = params.get("filter");
  const filter: ComparisonFilter = filterValue === "direct" || filterValue === "differences" ? filterValue : "all";
  const rows = comparisonRows(topics, positions, selected, filter);
  const complete = rows.filter((r) => r.cells.length >= 2);
  const sparse = rows.filter((r) => r.cells.length < 2);
  const showSparse = params.get("sparse") === "1" || selected.length < 2 || scoped || !complete.length;
  const visible = showSparse ? [...complete, ...sparse] : complete;
  const requested = params.get("open");
  const open = requested === "none" ? null : visible.find((row) => row.id === requested)?.id
    ?? visible.find((r) => r.cells.length)?.id ?? null;
  return {
    selected, topics, scoped, filter, visible, open, showSparse,
    sparseCount: scoped || selected.length < 2 || !complete.length ? 0 : sparse.length,
    table: params.get("view") === "table",
    details: params.get("details") === "1",
  };
}

import { evidence, orgName } from "@/lib/evidence";
import type { ScopeId } from "@/lib/format";
import { companyGrowthDelta, companyGrowthPct, periodsComparable } from "@/lib/comparability";
import {
  companiesInScope,
  periodLabel,
  previousPeriodId,
  snapshot,
} from "@/lib/snapshot";

export type Development = {
  id: string;
  date: string;
  dateKind: "policy" | "reporting-period";
  title: string;
  detail: string;
  href: string;
  sourceLabel: string;
};

function inScope(slug: string, scope: ScopeId): boolean {
  if (scope === "all") return true;
  const company = snapshot.companies.find((item) => item.slug === slug);
  if (!company) return scope !== "tech-company";
  if (scope === "tech-all") {
    return company.orgType === "tech-company" || company.orgType === "venture" || company.orgType === "tech-association";
  }
  return company.orgType === "tech-company" || company.orgType === "venture";
}

function periodEnd(periodId: string): string {
  const [year, quarter] = periodId.split("-q");
  const month = { "1": "03-31", "2": "06-30", "3": "09-30", "4": "12-31" }[quarter ?? ""] ?? "12-31";
  return `${year}-${month}`;
}

/** Sourced developments for the homepage. Timing is not treated as cause. */
export function homepageDevelopments(periodId: string, scope: ScopeId): Development[] {
  const items: Development[] = [];
  const cutoff = periodEnd(periodId);

  const openai = evidence.timelines.find((item) => item.id === "openai-licensing-2023-to-2026");
  if (openai && inScope("openai", scope)) {
    const latest = [...openai.events].sort((a, b) => b.date.localeCompare(a.date))[0];
    if (latest && latest.date <= cutoff) {
      items.push({
        id: "openai-licensing",
        date: latest.date,
        dateKind: "policy",
        title: "OpenAI’s dated statements on licensing",
        detail: openai.shift ?? latest.text,
        href: "/timelines/openai-licensing-2023-to-2026",
        sourceLabel: "Position history",
      });
    }
  }

  const overwatch = evidence.provisions.find((item) => item.id === "ai-overwatch");
  if (overwatch) {
    const steps = [...overwatch.steps].filter((step) => step.date <= cutoff).sort((a, b) => b.date.localeCompare(a.date));
    const moved = steps.find((step) => /S\. 6088|H\.R\. 11244|license language/i.test(`${step.vehicle} ${step.text}`)) ?? steps[0];
    if (moved) {
      items.push({
        id: "ai-overwatch",
        date: moved.date,
        dateKind: "policy",
        title: "AI OVERWATCH license language across bills",
        detail: `${moved.vehicle}: ${moved.text}`,
        href: "/provisions/ai-overwatch",
        sourceLabel: "Provision history",
      });
    }
  }

  const microsoft = evidence.timelines.find((item) => item.id === "microsoft-licensing-2023-to-2026");
  if (microsoft && inScope("microsoft", scope)) {
    const latest = [...microsoft.events].sort((a, b) => b.date.localeCompare(a.date))[0];
    if (latest && latest.date <= cutoff && microsoft.shift) {
      items.push({
        id: "microsoft-licensing",
        date: latest.date,
        dateKind: "policy",
        title: "Microsoft’s dated statements on licensing",
        detail: microsoft.shift,
        href: "/timelines/microsoft-licensing-2023-to-2026",
        sourceLabel: "Position history",
      });
    }
  }

  const priorId = previousPeriodId(periodId);
  if (priorId) {
    const movers = companiesInScope(scope)
      .map((company) => {
        const now = company.byPeriod[periodId];
        const before = company.byPeriod[priorId];
        if (!now || !(now.lobbiedHouse || now.lobbiedSenate)) return null;
        if (!periodsComparable(before, now)) return null;
        if ((now.amount ?? 0) < 250_000 && (before?.amount ?? 0) < 250_000) return null;
        const delta = companyGrowthDelta(company, priorId, periodId);
        const pct = companyGrowthPct(company, priorId, periodId);
        if (delta == null || pct == null) return null;
        return { company, delta, pct, amount: now.amount };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null)
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
    const top = movers[0];
    if (top) {
      const direction = top.delta > 0 ? "rose" : "fell";
      items.push({
        id: `spend-${top.company.slug}-${periodId}`,
        date: periodId,
        dateKind: "reporting-period",
        title: `${top.company.name} spending ${direction} from the prior quarter`,
        detail: `Comparable all-issue totals: the reporting basis matches in ${periodLabel(priorId)} and ${periodLabel(periodId)}. This is a spending change, not a policy outcome.`,
        href: `/companies/${top.company.slug}`,
        sourceLabel: "Company profile",
      });
    }
  }

  const objective = [...evidence.objectives]
    .filter((item) => item.date <= cutoff && (item.textOutcome === "adopted" || item.textOutcome === "partial" || item.textOutcome === "rejected"))
    .filter((item) => inScope(item.entity, scope) || scope === "all")
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  if (objective) {
    items.push({
      id: `objective-${objective.id}`,
      date: objective.date,
      dateKind: "policy",
      title: `${orgName(objective.entity)} asked for a specific change`,
      detail: `${objective.request} Recorded outcome: ${objective.textOutcome}. Adoption in text is not proof that the organization caused the change.`,
      href: `/objectives/${objective.id}`,
      sourceLabel: "Objective and outcome",
    });
  }

  const seen = new Set<string>();
  return items
    .filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5);
}

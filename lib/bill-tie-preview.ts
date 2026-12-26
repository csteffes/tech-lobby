import type { TiePreview } from "@/lib/bill-ties";

const priority = new Map(["nvidia", "openai", "anthropic"].map((slug, index) => [slug, index]));

export function compareBillCompanies(a: string, b: string) {
  return (priority.get(a) ?? priority.size) - (priority.get(b) ?? priority.size);
}

// Never pad an incomplete row of bill-specific logos with sponsor-only ties.
export function visibleTies(ties: TiePreview, overlap: boolean, firm?: string) {
  // Apply the financial filter in evidence order, then promote firms within each group.
  const eligible = overlap ? ties.slugs.slice(0, ties.overlaps) : ties.slugs;
  const lawmakerStart = ties.direct + ties.nonprofit;
  const slugs = [
    ...eligible.slice(0, ties.direct).sort(compareBillCompanies),
    ...eligible.slice(ties.direct, lawmakerStart).sort(compareBillCompanies),
    ...eligible.slice(lawmakerStart).sort(compareBillCompanies),
  ];
  const index = firm ? slugs.indexOf(firm) : -1;
  const match = index < 0 ? 0 : index;
  const group = match < ties.direct ? "Bill" : match < lawmakerStart ? "Nonprofit" : "Lawmakers";
  const available = group === "Bill" ? ties.direct : group === "Nonprofit" ? ties.nonprofit : slugs.length;
  const shown = index < 0 ? slugs.slice(0, Math.min(4, available)) : [slugs[index]];
  return { slugs, shown, group };
}

import type { TiePreview } from "@/lib/bill-ties";

// Never pad an incomplete row of bill-specific logos with sponsor-only ties.
export function visibleTies(ties: TiePreview, overlap: boolean, firm?: string) {
  const slugs = overlap ? ties.slugs.slice(0, ties.overlaps) : ties.slugs;
  const index = firm ? slugs.indexOf(firm) : -1;
  const match = index < 0 ? 0 : index;
  const group = match < ties.direct ? "Bill" : match < ties.direct + ties.nonprofit ? "Nonprofit" : "Lawmakers";
  const available = group === "Bill" ? ties.direct : group === "Nonprofit" ? ties.nonprofit : slugs.length;
  const shown = index < 0 ? slugs.slice(0, Math.min(4, available)) : [slugs[index]];
  return { slugs, shown, group };
}

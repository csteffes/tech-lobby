import type { TiePreview } from "@/lib/bill-ties";
import { compareCompanyPriority } from "@/lib/company-priority";

// Never pad an incomplete row of bill-specific logos with sponsor-only ties.
export function visibleTies(ties: TiePreview, overlap: boolean, firm?: string) {
  // Apply the financial filter in evidence order, then promote firms within each group.
  const eligible = overlap ? ties.slugs.slice(0, ties.overlaps) : ties.slugs;
  const lawmakerStart = ties.direct + ties.nonprofit;
  const slugs = [
    ...eligible.slice(0, ties.direct).sort(compareCompanyPriority),
    ...eligible.slice(ties.direct, lawmakerStart).sort(compareCompanyPriority),
    ...eligible.slice(lawmakerStart).sort(compareCompanyPriority),
  ];
  const index = firm ? slugs.indexOf(firm) : -1;
  const match = index < 0 ? 0 : index;
  const group = match < ties.direct ? "Bill" : match < lawmakerStart ? "Nonprofit" : "Lawmakers";
  const available = group === "Bill" ? ties.direct : group === "Nonprofit" ? ties.nonprofit : slugs.length;
  const shown = index < 0 ? slugs.slice(0, Math.min(4, available)) : [slugs[index]];
  return { slugs, shown, group };
}

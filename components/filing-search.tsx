import { registrantLabel } from "@/lib/firms";
import type { ComponentProps } from "react";
import type { Filing } from "@/lib/format";
import { billBySlug } from "@/lib/congress";
import { filingBillSlugs } from "@/lib/filing-bills";
import { FilingResults } from "@/components/filing-results";

type Props = Omit<ComponentProps<typeof FilingResults>, "filings"> & { filings: Filing[] };

// Resolve the full-text index here so the browser only receives the relevant
// labels, not the complete bill, member and disclosure datasets.
export function FilingSearch({ filings, ...props }: Props) {
  return <FilingResults {...props} filings={filings.map(filing => ({
    ...filing,
    registrantLabel: registrantLabel(filing),
    billKeywords: filingBillSlugs(filing).map(slug => {
      const bill = billBySlug(slug);
      return [slug, bill?.label, bill?.title, bill?.officialTitle, ...(bill?.aliases ?? [])].join(" ");
    }).join(" "),
  }))} />;
}

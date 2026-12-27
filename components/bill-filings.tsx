import { SourceLink } from "@/components/ui-bits";
import { isOutsideFirmFiling, registrantLabel } from "@/lib/firms";
import { periodLabel, type Filing } from "@/lib/snapshot";

export function BillFilings({ filings }: { filings: Filing[] }) {
  return (
    <details className="text-xs leading-5">
      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
        {filings.length} {filings.length === 1 ? "filing" : "filings"} naming this bill
      </summary>
      <ul className="mt-1 space-y-1 [overflow-wrap:anywhere]">
        {filings.map((f) => (
          <li key={f.uuid}>
            {periodLabel(f.periodId)} · {isOutsideFirmFiling(f) ? "Outside firm" : "In-house"} ·{" "}
            <SourceLink href={f.documentUrl}>{registrantLabel(f)}</SourceLink>
            {f.clientName !== f.registrantName && f.clientName !== f.companyName && <> · Filed for {f.clientName}</>}
          </li>
        ))}
      </ul>
    </details>
  );
}

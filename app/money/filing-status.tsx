import Link from "next/link";
import { formatDay } from "@/lib/congress";
import { campaignCycles, cycleLabel, cycleQuery, type IndependentExpenditure } from "@/lib/fec";
import { electionMoney } from "@/lib/nonprofit-election";
import { SourceLink } from "@/components/ui-bits";

export function CycleLinks({ cycle, path }: { cycle: number; path: string }) {
  if (campaignCycles.length < 2) return null;
  return (
    <nav aria-label="Election cycle" className="flex flex-wrap gap-2 text-sm">
      {campaignCycles.map((year) => (
        <Link key={year} href={path + cycleQuery(year)} aria-current={year === cycle ? "page" : undefined}
          className="rounded-lg border px-3 py-2 hover:underline aria-[current=page]:bg-muted">
          {cycleLabel(year)}
        </Link>
      ))}
    </nav>
  );
}

export function EarlyReports({ rows }: { rows: IndependentExpenditure[] }) {
  if (!rows.length) return null;
  return (
    <section className="space-y-2 rounded-lg border p-4 text-sm">
      <h3 className="font-semibold">Provisional spending</h3>
      <p className="leading-6 text-muted-foreground">
        These 24-hour and 48-hour notices cover spending after each committee’s latest regular report.
        We keep them separate from the totals until a regular filing covers those dates.
      </p>
      <ul className="divide-y">
        {rows.map(row => (
          <li key={[row.committeeId, row.candidateId, row.side].join("-")} className="flex flex-wrap justify-between gap-2 py-2">
            <span>{row.side === "support" ? "For" : "Against"} {row.candidate} · {formatDay(row.first)}
              {row.first !== row.last && ` – ${formatDay(row.last)}`} · {row.committeeId}</span>
            <SourceLink href={row.sourceUrl}>{electionMoney(row.amount)}</SourceLink>
          </li>
        ))}
      </ul>
    </section>
  );
}

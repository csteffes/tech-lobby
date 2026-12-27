"use client";

import { useState } from "react";
import { ChartColumn } from "lucide-react";
import { CompanyIdentity } from "@/components/company-logo";
import { formatMoney, formatRankedMoney } from "@/lib/format";
import { withQuery } from "@/lib/query";
import type { TrendCompany } from "@/lib/trend-explorer";
import { signedChange } from "@/lib/trend-map";

export function TrendsTable({ rows, amountLabel, prior, context, onInspect }: {
  rows: TrendCompany[];
  onInspect: (slug: string) => void;
  amountLabel: string;
  prior: string | null;
  context: { period: string; chamber: string; scope: string; window?: string };
}) {
  const [sort, setSort] = useState("amount");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(20);
  const needle = query.trim().toLowerCase();
  const visible = rows
    .filter((row) => row.name.toLowerCase().includes(needle))
    .sort((a, b) => {
      if (sort === "delta") return (b.delta ?? -Infinity) - (a.delta ?? -Infinity);
      if (sort === "pct") return (b.pct ?? -Infinity) - (a.pct ?? -Infinity);
      if (sort === "bills") return b.bills.length - a.bills.length;
      return (b.amount ?? -1) - (a.amount ?? -1);
    });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 sm:items-center sm:justify-between">
        <input
          type="search"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setLimit(20); }}
          placeholder="Find an organization"
          aria-label="Find an organization"
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm sm:max-w-xs"
        />
        <select
          aria-label="Sort by"
          value={sort}
          onChange={(event) => { setSort(event.target.value); setLimit(20); }}
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm sm:w-auto"
        >
          <option value="amount">Highest total</option>
          <option value="bills">Most bills named</option>
          {prior && <option value="delta">Dollar change</option>}
          {prior && <option value="pct">Percent change</option>}
        </select>
      </div>
      <p className="text-xs text-muted-foreground">
        {amountLabel} · {rows.length.toLocaleString("en-US")} organizations · {rows.filter(row => (row.amount ?? 0) > 0).length.toLocaleString("en-US")} with positive totals
        {prior && <> · Changes vs {prior}. A dash means the reports cannot be compared.</>}
      </p>
      {visible.length ? (
        <table className="w-full table-fixed text-xs sm:text-sm">
          <thead>
            <tr className="border-y text-left text-xs text-muted-foreground">
              <th className="py-2 font-medium">Organization</th>
              <th className="hidden w-14 text-right font-medium sm:table-cell lg:w-20">Bills</th>
              <th className="w-[4.5rem] text-right font-medium sm:w-24 lg:w-32">Total</th>
              {prior ? (
                <>
                  <th className="w-[4.5rem] text-right font-medium sm:w-24 lg:w-32">Change</th>
                  <th className="hidden w-20 text-right font-medium sm:table-cell">%</th>
                </>
              ) : null}
              <th className="w-10 text-right font-medium sm:w-20 lg:w-28"><span className="sr-only sm:not-sr-only">Insights</span></th>
            </tr>
          </thead>
          <tbody className="divide-y border-b">
            {visible.slice(0, limit).map((row) => (
              <tr key={row.slug}>
                <td className="py-2 pr-1">
                  <CompanyIdentity
                    slug={row.slug} name={row.name} href={withQuery(`/companies/${row.slug}`, context)}
                    className="align-middle max-[420px]:[&>span]:hidden" nameClassName="[overflow-wrap:anywhere]"
                  />
                  <div className="text-xs text-muted-foreground sm:hidden">{row.bills.length} {row.bills.length === 1 ? "bill" : "bills"}</div>
                </td>
                <td className="hidden text-right sm:table-cell">{row.bills.length}</td>
                <td className="text-right font-medium" title={formatMoney(row.amount)}>
                  {row.amount !== null ? formatRankedMoney(row.amount) : <span className="text-xs text-muted-foreground">Undisclosed</span>}
                </td>
                {prior ? (
                  <>
                    <td className="text-right">
                      {row.delta == null ? "—" : `${row.delta > 0 ? "+" : ""}${formatRankedMoney(row.delta)}`}
                      {row.pct != null && <div className="text-xs text-muted-foreground sm:hidden">{signedChange(row.pct, true)}</div>}
                    </td>
                    <td className="hidden text-right text-muted-foreground sm:table-cell">{row.pct == null ? "—" : signedChange(row.pct, true)}</td>
                  </>
                ) : null}
                <td className="text-right">
                  <button type="button" className="inline-flex min-h-11 min-w-10 items-center justify-center gap-1 text-xs font-semibold text-primary hover:underline"
                    aria-label={`Inspect ${row.name}`} aria-controls="trend-details" onClick={() => onInspect(row.slug)}>
                    <ChartColumn size={16} aria-hidden /><span className="hidden sm:inline">Inspect</span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p role="status" className="py-6 text-sm text-muted-foreground">No organizations match your search.</p>
      )}
      {visible.length > limit ? (
        <button type="button" className="min-h-10 text-sm font-medium text-primary hover:underline" onClick={() => setLimit(limit + 20)}>
          Show {Math.min(20, visible.length - limit)} more ({visible.length - limit} remaining)
        </button>
      ) : null}
    </div>
  );
}

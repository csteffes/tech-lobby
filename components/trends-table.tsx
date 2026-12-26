"use client";

import { useState } from "react";
import { CompanyIdentity } from "@/components/company-logo";
import { Delta } from "@/components/delta";
import { formatMoney, formatRankedMoney } from "@/lib/format";
import { withQuery } from "@/lib/query";
import type { Mover } from "@/lib/trends";

export function TrendsTable({ rows, amountLabel, prior, context }: {
  rows: Mover[];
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
      return Number(b.reported) - Number(a.reported) || b.amount - a.amount;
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
        {prior ? (
          <select
            aria-label="Sort by"
            value={sort}
            onChange={(event) => { setSort(event.target.value); setLimit(20); }}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm sm:w-auto"
          >
            <option value="amount">Highest total</option>
            <option value="delta">Dollar change</option>
            <option value="pct">Percent change</option>
          </select>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">
        {amountLabel}{prior ? ` vs ${prior}. A dash means the reports cannot be compared.` : ""}
      </p>
      {visible.length ? (
        <table className="w-full table-fixed text-sm">
          <thead>
            <tr className="border-y text-left text-xs text-muted-foreground">
              <th className="py-2 font-medium">Organization</th>
              <th className="w-20 text-right font-medium sm:w-32">Total</th>
              {prior ? (
                <>
                  <th className="w-20 text-right font-medium sm:w-32">Change</th>
                  <th className="hidden w-20 text-right font-medium sm:table-cell">%</th>
                </>
              ) : null}
            </tr>
          </thead>
          <tbody className="divide-y border-b">
            {visible.slice(0, limit).map((row) => (
              <tr key={row.slug}>
                <td className="py-2 pr-1">
                  <CompanyIdentity
                    slug={row.slug} name={row.name} href={withQuery(`/companies/${row.slug}`, context)}
                    className="align-middle" nameClassName="[overflow-wrap:anywhere]"
                  />
                </td>
                <td className="text-right font-medium" title={row.reported ? formatMoney(row.amount) : "Unreported"}>
                  {row.reported ? formatRankedMoney(row.amount) : <span className="text-xs text-muted-foreground">Unreported</span>}
                </td>
                {prior ? (
                  <>
                    <td className="text-right">
                      {row.delta == null ? "—" : `${row.delta > 0 ? "+" : ""}${formatRankedMoney(row.delta)}`}
                      {row.pct != null ? <div className="text-xs sm:hidden"><Delta pct={row.pct} /></div> : null}
                    </td>
                    <td className="hidden text-right sm:table-cell"><Delta pct={row.pct} /></td>
                  </>
                ) : null}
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

"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CompanyIdentity } from "@/components/company-logo";
import { Delta } from "@/components/delta";
import { formatCompactMoney } from "@/lib/format";
import type { Mover } from "@/lib/trends";

type SortKey = "amount" | "delta" | "pct";

export function TrendsTable({ rows, amountLabel = "This quarter" }: { rows: Mover[]; amountLabel?: string }) {
  const [sort, setSort] = useState<SortKey>("amount");
  const [query, setQuery] = useState("");

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = needle ? rows.filter((row) => row.name.toLowerCase().includes(needle)) : rows;
    return [...filtered].sort((a, b) => {
      if (sort === "delta") return b.delta - a.delta;
      if (sort === "pct") return (b.pct ?? -Infinity) - (a.pct ?? -Infinity);
      return b.amount - a.amount;
    });
  }, [rows, sort, query]);

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Find an organization"
          aria-label="Find an organization"
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm sm:max-w-xs"
        />
        <div className="flex gap-1">
          {(
            [
              ["amount", "Total"],
              ["delta", "Dollar change"],
              ["pct", "Percent change"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSort(key)}
              className={
                sort === key
                  ? "rounded-md border border-foreground bg-foreground px-2 py-1 text-xs font-semibold text-background"
                  : "rounded-md border px-2 py-1 text-xs font-semibold text-muted-foreground"
              }
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="border-b bg-muted/40 text-left">
              <th className="px-3 py-2 font-semibold">Organization</th>
              <th className="px-3 py-2 text-right font-semibold">{amountLabel}</th>
              <th className="px-3 py-2 text-right font-semibold">Change</th>
              <th className="px-3 py-2 text-right font-semibold">%</th>
            </tr>
          </thead>
          <tbody>
            {visible.slice(0, 40).map((row) => (
              <tr key={row.slug} className="border-b last:border-0">
                <td className="px-3 py-2">
                  <Link href={`/companies/${row.slug}`} className="inline-flex items-center gap-2 hover:underline">
                    <CompanyIdentity slug={row.slug} name={row.name} />
                  </Link>
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{formatCompactMoney(row.amount)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatCompactMoney(row.delta)}</td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {row.comparable ? <Delta pct={row.pct} /> : "Not comparable"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        Showing {Math.min(visible.length, 40)} of {visible.length}. Percent change is shown only when both windows use the same reporting basis.
      </p>
    </div>
  );
}

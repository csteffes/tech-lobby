"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import { formatMoney, formatRankedMoney } from "@/lib/format";
import { withQuery } from "@/lib/query";
import type { DirectoryParams } from "@/lib/directory";
import type { FirmProfile } from "@/lib/firms";

type FirmRow = Pick<FirmProfile, "name" | "registrantName" | "slug" | "income" | "latestIncome" | "filingCount" | "clientCount"> & { clients: string[] };

export function FirmsTable({ firms, filters, end }: { firms: FirmRow[]; filters: DirectoryParams; end: string }) {
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState("income");
  const [limit, setLimit] = useState(40);
  const ranked = useMemo(() => [...firms].sort((a, b) => {
    if (sortBy === "filings") return b.filingCount - a.filingCount;
    if (sortBy === "clients") return b.clientCount - a.clientCount;
    if (sortBy === "latest") return (b.latestIncome ?? -1) - (a.latestIncome ?? -1);
    return (b.income ?? -1) - (a.income ?? -1);
  }).map((firm, index) => ({ ...firm, rank: index + 1 })), [firms, sortBy]);
  const needle = query.trim().toLowerCase();
  const rows = needle ? ranked.filter((firm) =>
    firm.name.toLowerCase().includes(needle) || firm.registrantName.toLowerCase().includes(needle) ||
    firm.clients.some((name) => name.toLowerCase().includes(needle))
  ) : ranked;
  const latest = sortBy === "latest";

  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap gap-2 sm:justify-between">
        <Input
          type="search"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setLimit(40); }}
          placeholder="Find a firm or client"
          aria-label="Filter lobbying firms"
          className="h-10 sm:max-w-sm"
        />
        <select
          value={sortBy}
          onChange={(event) => { setSortBy(event.target.value); setLimit(40); }}
          aria-label="Sort firms"
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm sm:w-auto"
        >
          <option value="income">Highest reported income</option>
          {filters.window !== "quarter" ? <option value="latest">Highest income in {end}</option> : null}
          <option value="filings">Most filings</option>
          <option value="clients">Most clients</option>
        </select>
      </div>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        Showing {Math.min(limit, rows.length)} of {rows.length} firms. Totals exclude fees without a reported amount.
      </p>
      {!rows.length ? (
        <p className="border-t py-6 text-sm text-muted-foreground">No lobbying firms match these filters.</p>
      ) : (
        <table className="w-full table-fixed text-left text-sm">
          <thead className="border-y text-xs text-muted-foreground">
            <tr>
              <th className="w-9 py-2 font-medium sm:w-14">Rank</th>
              <th className="font-medium">Firm</th>
              <th className="hidden w-20 text-right font-medium sm:table-cell">Filings</th>
              <th className="hidden w-20 text-right font-medium sm:table-cell">Clients</th>
              <th className="w-24 text-right font-medium sm:w-36">{latest ? `${end} income` : "Income"}</th>
            </tr>
          </thead>
          <tbody className="divide-y border-b">
            {rows.slice(0, limit).map((firm) => {
              const amount = latest ? firm.latestIncome : firm.income;
              return (
                <tr key={firm.slug} className="hover:bg-muted/40">
                  <td className="text-xs text-muted-foreground">{firm.rank}</td>
                  <td className="py-2 pr-1">
                    <Link className="font-medium [overflow-wrap:anywhere] hover:underline" href={withQuery(`/firms/${firm.slug}`, filters)}>
                      {firm.name}
                    </Link>
                    <p className="mt-1 text-xs text-muted-foreground sm:hidden">
                      {firm.filingCount} {firm.filingCount === 1 ? "filing" : "filings"} · {firm.clientCount} {firm.clientCount === 1 ? "client" : "clients"}
                    </p>
                    <p className="mt-0.5 hidden truncate text-xs text-muted-foreground sm:block">
                      {(needle ? [...firm.clients].sort((a, b) =>
                        Number(b.toLowerCase().includes(needle)) - Number(a.toLowerCase().includes(needle))
                      ) : firm.clients).slice(0, 3).join(" · ")}{firm.clients.length > 3 ? ` +${firm.clients.length - 3}` : ""}
                    </p>
                  </td>
                  <td className="hidden text-right sm:table-cell">{firm.filingCount}</td>
                  <td className="hidden text-right sm:table-cell">{firm.clientCount}</td>
                  <td className="text-right" title={formatMoney(amount)}>
                    {amount == null ? <span className="text-xs text-muted-foreground">Unreported</span> :
                      <span className="font-semibold">{formatRankedMoney(amount)}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {rows.length > limit ? (
        <button type="button" onClick={() => setLimit(limit + 40)} className="min-h-10 text-sm font-medium text-primary hover:underline">
          Show {Math.min(40, rows.length - limit)} more ({rows.length - limit} remaining)
        </button>
      ) : null}
    </div>
  );
}

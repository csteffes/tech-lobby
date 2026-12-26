"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCompactMoney, formatMoney } from "@/lib/format";
import type { FirmProfile } from "@/lib/firms";

type SortId = "income" | "filings" | "clients" | "latest";

export function FirmsTable({ firms }: { firms: FirmProfile[] }) {
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortId>("income");
  const [limit, setLimit] = useState(40);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matching = firms.filter((firm) => {
      if (!needle) return true;
      if (firm.name.toLowerCase().includes(needle)) return true;
      return firm.clients.some((client) => client.name.toLowerCase().includes(needle));
    });
    return [...matching].sort((a, b) => {
      if (sortBy === "filings") return b.filingCount - a.filingCount || b.income - a.income;
      if (sortBy === "clients") return b.clientCount - a.clientCount || b.income - a.income;
      if (sortBy === "latest") return b.latestIncome - a.latestIncome || b.income - a.income;
      return b.income - a.income || b.filingCount - a.filingCount;
    });
  }, [firms, query, sortBy]);

  const shown = rows.slice(0, limit);

  return (
    <div className="space-y-4">
      <div className="grid gap-2.5 sm:grid-cols-2">
        <Input
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setLimit(40);
          }}
          placeholder="Filter by firm or client"
          aria-label="Filter lobbying firms"
          className="h-10"
        />
        <select
          value={sortBy}
          onChange={(event) => setSortBy(event.target.value as SortId)}
          aria-label="Sort firms"
          className="h-10 rounded-lg border border-input bg-background px-3 text-sm text-foreground"
        >
          <option value="income">Sort: Highest reported income</option>
          <option value="latest">Sort: Highest income this quarter</option>
          <option value="filings">Sort: Most filings</option>
          <option value="clients">Sort: Most clients</option>
        </select>
      </div>

      <p className="text-xs text-muted-foreground">
        Showing <strong className="text-foreground">{shown.length}</strong> of{" "}
        <strong className="text-foreground">{rows.length}</strong> firms
      </p>

      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed bg-card px-4 py-10 text-center text-sm text-muted-foreground">
          No lobbying firms match that search.
        </p>
      ) : (
        <>
          <ul className="grid gap-3 md:hidden">
            {shown.map((firm, index) => (
              <li key={firm.slug} className="rounded-xl border bg-card p-4">
                <p className="text-xs text-muted-foreground">#{index + 1}</p>
                <Link href={`/firms/${firm.slug}`} className="font-heading text-lg font-extrabold hover:underline">
                  {firm.name}
                </Link>
                <p className="mt-2 text-sm font-semibold tabular-nums">{formatMoney(firm.income)}</p>
                <p className="text-xs text-muted-foreground">
                  {firm.filingCount} filings · {firm.clientCount} clients
                </p>
                <p className="mt-2 text-xs leading-5 text-muted-foreground">
                  {firm.clients
                    .slice(0, 3)
                    .map((client) => client.name)
                    .join(" · ")}
                  {firm.clients.length > 3 ? ` · +${firm.clients.length - 3} more` : ""}
                </p>
              </li>
            ))}
          </ul>

          <div className="hidden rounded-xl border bg-card md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">#</TableHead>
                  <TableHead>Firm</TableHead>
                  <TableHead className="text-right">Reported income</TableHead>
                  <TableHead className="text-right">Filings</TableHead>
                  <TableHead className="text-right">Clients</TableHead>
                  <TableHead>Clients kept this quarter</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((firm, index) => (
                  <TableRow key={firm.slug}>
                    <TableCell className="align-top text-xs tabular-nums text-muted-foreground">
                      {index + 1}
                    </TableCell>
                    <TableCell className="max-w-sm align-top whitespace-normal">
                      <Link href={`/firms/${firm.slug}`} className="font-semibold hover:underline">
                        {firm.name}
                      </Link>
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">
                        {firm.clients
                          .slice(0, 4)
                          .map((client) => client.name)
                          .join(" · ")}
                        {firm.clients.length > 4 ? ` · +${firm.clients.length - 4}` : ""}
                      </p>
                    </TableCell>
                    <TableCell className="align-top text-right tabular-nums">
                      <div className="font-semibold">{formatMoney(firm.income)}</div>
                      <div className="text-xs text-muted-foreground">
                        {formatCompactMoney(firm.latestIncome)} this quarter
                      </div>
                    </TableCell>
                    <TableCell className="align-top text-right tabular-nums">{firm.filingCount}</TableCell>
                    <TableCell className="align-top text-right tabular-nums">{firm.clientCount}</TableCell>
                    <TableCell className="align-top text-sm text-muted-foreground">
                      {firm.priorClientCount > 0
                        ? `${firm.retainedClients} of ${firm.priorClientCount}`
                        : "No prior quarter"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {rows.length > limit ? (
            <div className="text-center">
              <button
                type="button"
                onClick={() => setLimit((value) => value + 40)}
                className="rounded-lg bg-muted px-4 py-1.5 text-xs font-medium hover:bg-muted/80"
              >
                Show 40 more ({rows.length - limit} remaining)
              </button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import { CompanyIdentity } from "@/components/company-logo";
import { Delta } from "@/components/delta";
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

export type LeaderboardRow = {
  slug: string;
  name: string;
  amount: number;
  qoqPct: number | null;
  yoyPct: number | null;
  spark: number[];
};

export function HomeLeaderboard({
  rows,
  periodLabel,
}: {
  rows: LeaderboardRow[];
  periodLabel: string;
}) {
  const [query, setQuery] = useState("");
  const [openSlug, setOpenSlug] = useState<string | null>(null);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = needle ? rows.filter((row) => row.name.toLowerCase().includes(needle)) : rows;
    return filtered.slice(0, needle ? 25 : 10);
  }, [rows, query]);

  return (
    <div className="space-y-3">
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search companies"
        aria-label="Search companies"
        className="h-10 sm:max-w-sm"
      />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10">Rank</TableHead>
            <TableHead>Company</TableHead>
            <TableHead className="text-right">{periodLabel}</TableHead>
            <TableHead className="text-right">QoQ</TableHead>
            <TableHead className="hidden text-right sm:table-cell">YoY</TableHead>
            <TableHead className="hidden text-right md:table-cell">Trend</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.map((row, index) => {
            const sparkMax = Math.max(...row.spark, 1);
            const open = openSlug === row.slug;
            return (
              <TableRow key={row.slug}>
                <TableCell className="align-top text-xs tabular-nums text-muted-foreground">{index + 1}</TableCell>
                <TableCell className="whitespace-normal">
                  <CompanyIdentity slug={row.slug} name={row.name} href={`/companies/${row.slug}`} />
                  <button
                    type="button"
                    className="mt-1 text-xs text-muted-foreground underline-offset-2 hover:underline sm:hidden"
                    aria-expanded={open}
                    onClick={() => setOpenSlug(open ? null : row.slug)}
                  >
                    {open ? "Hide details" : "More"}
                  </button>
                  {open ? (
                    <p className="mt-1 text-xs text-muted-foreground sm:hidden">
                      YoY <Delta pct={row.yoyPct} empty="Not comparable" />
                    </p>
                  ) : null}
                </TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{formatMoney(row.amount)}</TableCell>
                <TableCell className="text-right">
                  <Delta pct={row.qoqPct} empty="Not comparable" />
                </TableCell>
                <TableCell className="hidden text-right sm:table-cell">
                  <Delta pct={row.yoyPct} empty="Not comparable" />
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  <div className="ml-auto flex h-7 w-24 items-end gap-0.5" aria-hidden="true">
                    {row.spark.map((value, sparkIndex) => (
                      <span
                        key={sparkIndex}
                        className="flex-1 rounded-t-[2px] bg-primary/70"
                        style={{ height: `${value > 0 ? Math.max(12, (value / sparkMax) * 100) : 4}%` }}
                        title={formatCompactMoney(value)}
                      />
                    ))}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      {visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">No companies match that search.</p>
      ) : null}
    </div>
  );
}

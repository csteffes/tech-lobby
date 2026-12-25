"use client";

import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatMoney, snapshot, type Filing } from "@/lib/snapshot";

export function FilingSearch({
  filings,
  emptyLabel,
}: {
  filings: Filing[];
  emptyLabel: string;
}) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return filings;
    return filings.filter((filing) => {
      const haystack = [
        filing.clientName,
        filing.registrantName,
        filing.excerpt,
        filing.issues.join(" "),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [filings, query]);

  return (
    <div className="space-y-3">
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search clients, firms, or issue text"
        aria-label="Search filings"
      />
      {filtered.length === 0 ? (
        <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          {query ? "No filings match that search." : emptyLabel}
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Client</TableHead>
              <TableHead className="hidden md:table-cell">Registrant</TableHead>
              <TableHead>Reported</TableHead>
              <TableHead className="hidden lg:table-cell">Issue text</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.slice(0, 40).map((filing) => (
              <TableRow key={filing.uuid}>
                <TableCell className="align-top whitespace-normal">
                  <a
                    href={filing.documentUrl}
                    className="font-medium text-foreground underline-offset-2 hover:underline"
                    target="_blank"
                    rel="noreferrer"
                  >
                    {filing.clientName}
                  </a>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {filing.categories.map((categoryId) => (
                      <Badge key={categoryId} variant="secondary">
                        {snapshot.categories.find((category) => category.id === categoryId)?.name ??
                          categoryId}
                      </Badge>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground md:hidden">
                    {filing.registrantName}
                  </p>
                  <p className="mt-2 text-xs leading-5 text-muted-foreground lg:hidden">
                    {filing.excerpt || "No specific-issue text on this filing."}
                  </p>
                </TableCell>
                <TableCell className="hidden align-top whitespace-normal text-muted-foreground md:table-cell">
                  {filing.registrantName}
                </TableCell>
                <TableCell className="align-top whitespace-nowrap">
                  <div>{formatMoney(filing.amount)}</div>
                  <div className="text-xs text-muted-foreground">
                    {filing.amountKind === "expenses"
                      ? "In-house expenses"
                      : filing.amountKind === "income"
                        ? "Firm income"
                        : "No amount"}
                  </div>
                </TableCell>
                <TableCell className="hidden max-w-md align-top whitespace-normal text-muted-foreground lg:table-cell">
                  {filing.excerpt || "No specific-issue text on this filing."}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {filtered.length > 40 ? (
        <p className="text-xs text-muted-foreground">
          Showing 40 of {filtered.length} matching filings. Narrow the search to see a smaller set.
        </p>
      ) : null}
    </div>
  );
}

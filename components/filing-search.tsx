"use client";

import { useMemo, useState } from "react";
import { CompanyIdentity, CompanyLogo } from "@/components/company-logo";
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
import { formatMoney, type Filing } from "@/lib/format";

export function FilingSearch({
  filings,
  categoryNames,
  emptyLabel,
  hideCompanyLink = false,
  periodLabels,
}: {
  filings: Filing[];
  categoryNames: Record<string, string>;
  emptyLabel: string;
  hideCompanyLink?: boolean;
  periodLabels?: Record<string, string>;
}) {
  const [query, setQuery] = useState("");
  const [chamber, setChamber] = useState<"all" | "congress" | "house" | "senate">("all");

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return filings.filter((filing) => {
      if (chamber === "congress" && !filing.lobbiedHouse && !filing.lobbiedSenate) return false;
      if (chamber === "house" && !filing.lobbiedHouse) return false;
      if (chamber === "senate" && !filing.lobbiedSenate) return false;
      if (!needle) return true;
      const haystack = [
        filing.companyName,
        filing.clientName,
        filing.registrantName,
        filing.excerpt,
        filing.agencies.join(" "),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [filings, query, chamber]);

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search clients, firms, agencies, or issue text"
          aria-label="Search filings"
          className="sm:max-w-sm"
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {[
            { id: "all" as const, label: "All filings" },
            { id: "congress" as const, label: "Congress" },
            { id: "house" as const, label: "House" },
            { id: "senate" as const, label: "Senate" },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setChamber(opt.id)}
              className={
                chamber === opt.id
                  ? "border-b-2 border-foreground pb-1 text-sm font-semibold text-foreground"
                  : "border-b-2 border-transparent pb-1 text-sm font-semibold text-muted-foreground hover:text-foreground"
              }
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          {query || chamber !== "all" ? "No filings match those filters." : emptyLabel}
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
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    {hideCompanyLink ? (
                      <span className="inline-flex items-center gap-2">
                        <CompanyLogo slug={filing.companySlug} name={filing.companyName} />
                        <a
                          href={filing.documentUrl}
                          className="font-medium text-foreground underline-offset-2 hover:underline"
                          target="_blank"
                          rel="noreferrer"
                        >
                          {filing.clientName}
                        </a>
                      </span>
                    ) : (
                      <CompanyIdentity
                        slug={filing.companySlug}
                        name={filing.companyName}
                        href={`/companies/${filing.companySlug}`}
                      />
                    )}
                    {periodLabels?.[filing.periodId] ? (
                      <span className="text-xs text-muted-foreground">
                        {periodLabels[filing.periodId]}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {filing.lobbiedHouse ? (
                      <Badge variant="outline">House</Badge>
                    ) : null}
                    {filing.lobbiedSenate ? (
                      <Badge variant="outline">Senate</Badge>
                    ) : null}
                    {filing.categories.map((categoryId) => (
                      <Badge key={categoryId} variant="secondary">
                        {categoryNames[categoryId] ?? categoryId}
                      </Badge>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground md:hidden">
                    {filing.registrantName}
                  </p>
                  <p className="mt-2 text-xs leading-5 text-muted-foreground lg:hidden">
                    {filing.excerpt || "No specific-issue text on this filing."}
                  </p>
                  <a
                    href={filing.documentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-block text-xs text-primary underline-offset-2 hover:underline"
                  >
                    Original LDA.gov filing
                  </a>
                </TableCell>
                <TableCell className="hidden align-top whitespace-normal text-muted-foreground md:table-cell">
                  {filing.registrantName}
                </TableCell>
                <TableCell className="align-top whitespace-nowrap">
                  <div className="tabular-nums">{formatMoney(filing.amount)}</div>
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

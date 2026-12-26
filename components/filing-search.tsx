"use client";

import { useMemo, useState } from "react";
import { CompanyIdentity, CompanyLogo } from "@/components/company-logo";
import { ScrollRow } from "@/components/scroll-row";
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
  emptyLabel,
  hideCompanyLink = false,
  periodLabels,
}: {
  filings: Filing[];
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

  const visible = filtered.slice(0, 40);

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search filings"
          aria-label="Search filings"
          className="h-10 sm:max-w-sm"
        />
        <ScrollRow wrap>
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
                  ? "border-b-2 border-foreground py-2 text-sm font-semibold text-foreground"
                  : "border-b-2 border-transparent py-2 text-sm font-semibold text-muted-foreground hover:text-foreground"
              }
            >
              {opt.label}
            </button>
          ))}
        </ScrollRow>
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          {query || chamber !== "all" ? "No filings match those filters." : emptyLabel}
        </p>
      ) : (
        <>
          <div className="divide-y divide-border md:hidden">
            {visible.map((filing) => (
              <article key={filing.uuid} className="space-y-2 py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    {hideCompanyLink ? (
                      <span className="inline-flex min-w-0 items-center gap-2">
                        <CompanyLogo slug={filing.companySlug} name={filing.companyName} />
                        <a
                          href={filing.documentUrl}
                          className="truncate font-medium text-foreground underline-offset-2 hover:underline"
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
                        className="min-w-0"
                        nameClassName="truncate"
                      />
                    )}
                    {periodLabels?.[filing.periodId] ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {periodLabels[filing.periodId]}
                      </p>
                    ) : null}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-semibold tabular-nums">{formatMoney(filing.amount)}</p>
                    <p className="text-xs text-muted-foreground">
                      {filing.amountKind === "expenses"
                        ? "In-house"
                        : filing.amountKind === "income"
                          ? "Firm income"
                          : "No amount"}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  {filing.lobbiedHouse ? <Badge variant="outline">House</Badge> : null}
                  {filing.lobbiedSenate ? <Badge variant="outline">Senate</Badge> : null}
                </div>
                <p className="text-xs text-muted-foreground">{filing.registrantName}</p>
                <p className="line-clamp-3 text-sm leading-5 text-muted-foreground">
                  {filing.excerpt || "No specific-issue text on this filing."}
                </p>
                <a
                  href={filing.documentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block text-sm text-primary underline-offset-2 hover:underline"
                >
                  Original LDA.gov filing
                </a>
              </article>
            ))}
          </div>

          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Client</TableHead>
                  <TableHead>Registrant</TableHead>
                  <TableHead className="text-right">Reported</TableHead>
                  <TableHead className="hidden lg:table-cell">Issue text</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((filing) => (
                  <TableRow key={filing.uuid}>
                    <TableCell className="align-top whitespace-normal">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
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
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {filing.lobbiedHouse ? <Badge variant="outline">House</Badge> : null}
                        {filing.lobbiedSenate ? <Badge variant="outline">Senate</Badge> : null}
                        <a
                          href={filing.documentUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-primary underline-offset-2 hover:underline"
                        >
                          Original filing
                        </a>
                      </div>
                      <p className="mt-2 line-clamp-2 text-xs leading-5 text-muted-foreground lg:hidden">
                        {filing.excerpt || "No specific-issue text on this filing."}
                      </p>
                    </TableCell>
                    <TableCell className="align-top whitespace-normal text-muted-foreground">
                      {filing.registrantName}
                    </TableCell>
                    <TableCell className="align-top text-right whitespace-nowrap">
                      <div className="font-medium tabular-nums">{formatMoney(filing.amount)}</div>
                      <div className="text-xs text-muted-foreground">
                        {filing.amountKind === "expenses"
                          ? "In-house expenses"
                          : filing.amountKind === "income"
                            ? "Firm income"
                            : "No amount"}
                      </div>
                    </TableCell>
                    <TableCell className="hidden max-w-md align-top whitespace-normal text-muted-foreground lg:table-cell">
                      <p className="line-clamp-3 leading-5">
                        {filing.excerpt || "No specific-issue text on this filing."}
                      </p>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
      {filtered.length > 40 ? (
        <p className="text-xs text-muted-foreground">
          Showing 40 of {filtered.length} matching filings. Narrow the search to see a smaller set.
        </p>
      ) : null}
    </div>
  );
}

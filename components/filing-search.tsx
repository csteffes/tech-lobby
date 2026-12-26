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
import { ExcerptText } from "@/components/excerpt-text";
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
  const [limit, setLimit] = useState(40);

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

  const visible = filtered.slice(0, limit);

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setLimit(40);
          }}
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
              onClick={() => {
                setChamber(opt.id);
                setLimit(40);
              }}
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
                <ExcerptText
                  text={filing.excerpt}
                  className="text-sm leading-5 text-muted-foreground"
                />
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
                      <ExcerptText
                        text={filing.excerpt}
                        className="mt-2 text-xs leading-5 text-muted-foreground lg:hidden"
                      />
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
                      <ExcerptText text={filing.excerpt} className="leading-5" />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
      {filtered.length > limit ? (
        <button
          type="button"
          onClick={() => setLimit((value) => value + 40)}
          className="w-full rounded-lg bg-muted px-4 py-2 text-xs font-medium text-foreground hover:bg-muted/80"
        >
          Load more ({filtered.length - limit} remaining)
        </button>
      ) : filtered.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          Showing {filtered.length.toLocaleString()} matching {filtered.length === 1 ? "filing" : "filings"}.
        </p>
      ) : null}
    </div>
  );
}

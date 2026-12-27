"use client";

import { useMemo, useState } from "react";
import { CompanyIdentity, CompanyLogo } from "@/components/company-logo";
import { CompanyFilters } from "@/components/company-priority";
import { Input } from "@/components/ui/input";
import { withQuery } from "@/lib/query";
import type { Chamber, DirectoryScope } from "@/lib/directory";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { billSearchKey, billSearchText } from "@/lib/bill-search";
import { ExcerptText } from "@/components/excerpt-text";
import { formatMoney, type Filing } from "@/lib/format";

function SourceDetail({ filing }: { filing: Filing }) {
  const updates = filing.replaces?.length ?? 0;
  return <div className="mt-1 text-xs leading-5 text-muted-foreground">
    {filing.formType && <span>LD-2 · {filing.formType}</span>}
    {filing.expenseMethod && <span> · Method {filing.expenseMethod}</span>}
    {updates > 0 && <span> · Replaces {updates} earlier {updates === 1 ? "report" : "reports"}</span>}
    {filing.replacedUuids?.map((uuid, i) => (
      <a key={uuid} className="ml-2 text-primary hover:underline" href={"https://lda.gov/filings/public/filing/" + uuid + "/print/"}>Earlier form {i+1} ↗</a>
    ))}
    {filing.aiContactHouse === false && filing.aiContactSenate === false && (filing.lobbiedHouse || filing.lobbiedSenate) &&
      <p>Congress appears elsewhere in the report, outside the AI activity.</p>}
  </div>;
}

function contacts(filing: Filing) {
  if (filing.lobbiedHouse && filing.lobbiedSenate) return "House and Senate";
  if (filing.lobbiedHouse) return "House only";
  if (filing.lobbiedSenate) return "Senate only";
  return "No chamber listed";
}

export function FilingResults({
  view,
  filings,
  emptyLabel,
  companyFilters = false,
  hideCompanyLink = false,
  periodLabels,
}: {
  view: { scope: DirectoryScope; chamber: Chamber };
  filings: (Filing & { billKeywords: string; registrantLabel: string })[];
  emptyLabel: string;
  companyFilters?: boolean;
  hideCompanyLink?: boolean;
  periodLabels?: Record<string, string>;
}) {
  const [query, setQuery] = useState("");
  const [companies, setCompanies] = useState<string[]>([]);
  const [limit, setLimit] = useState(40);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const citation = billSearchKey(query);
    const title = billSearchText(needle);
    return filings.filter((filing) => {
      if (companyFilters && companies.length && !companies.includes(filing.companySlug)) return false;
      if (!needle) return true;
      if (/^(?:hr|s|[hs](?:j|con)?res)\d+$/.test(citation)) {
        return filing.billKeywords.split(" ").includes(citation);
      }
      const haystack = [
        filing.billKeywords,
        filing.companyName,
        filing.clientName,
        filing.registrantName,
        filing.registrantLabel,
        filing.excerpt,
        filing.agencies.join(" "),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle) || (title.length > 0 && billSearchText(filing.billKeywords).includes(title));
    });
  }, [filings, query, companyFilters, companies]);

  const visible = filtered.slice(0, limit);

  return (
    <div className="space-y-3">
      {companyFilters && (
        <CompanyFilters selected={companies} onChange={(slugs) => {
          setCompanies(slugs);
          setLimit(40);
        }} />
      )}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setLimit(40);
          }}
          placeholder="Search names, bills and excerpts"
          aria-label="Search filings"
          className="h-10 sm:max-w-md"
        />
        <span role="status" className="text-sm text-muted-foreground">
          {filtered.length.toLocaleString("en-US")} {filtered.length === 1 ? "filing" : "filings"}
          {companyFilters && filtered.length > 1 && " · Newest first"}
        </span>
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          {query ? "No filings match those filters." : emptyLabel}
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
                          className="wrap-anywhere font-medium text-foreground underline-offset-2 hover:underline"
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
                        href={withQuery(`/companies/${filing.companySlug}`, { ...view, period: filing.periodId })}
                        className="min-w-0"
                        nameClassName="wrap-anywhere"
                      />
                    )}
                    {periodLabels?.[filing.periodId] ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {periodLabels[filing.periodId]}
                      </p>
                    ) : null}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-semibold tabular-nums">{filing.amountStatus === "below-threshold" ? "Less than $5,000" : formatMoney(filing.amount)}</p>
                    <p className="text-xs text-muted-foreground">
                      {filing.amountKind === "expenses"
                        ? filing.selfFiled === false ? "Expenses" : "In-house"
                        : filing.amountKind === "income"
                          ? "Firm income"
                          : "No amount"}
                    </p>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">{filing.registrantLabel} · {contacts(filing)}</p>
                <SourceDetail filing={filing} />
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
                            href={withQuery(`/companies/${filing.companySlug}`, { ...view, period: filing.periodId })}
                          />
                        )}
                        {periodLabels?.[filing.periodId] ? (
                          <span className="text-xs text-muted-foreground">
                            {periodLabels[filing.periodId]}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-muted-foreground">{contacts(filing)} ·</span>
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
                      {filing.registrantLabel}
                      <SourceDetail filing={filing} />
                    </TableCell>
                    <TableCell className="align-top text-right whitespace-nowrap">
                      <div className="font-medium tabular-nums">{filing.amountStatus === "below-threshold" ? "Less than $5,000" : formatMoney(filing.amount)}</div>
                      <div className="text-xs text-muted-foreground">
                        {filing.amountKind === "expenses"
                          ? filing.selfFiled === false ? "Reported expenses" : "In-house expenses"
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
      ) : null}
    </div>
  );
}

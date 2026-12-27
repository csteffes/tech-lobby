"use client";

import Link from "next/link";
import { Fragment, useLayoutEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowUpRight, Check, ChevronDown, Copy, Search, X } from "lucide-react";
import styles from "@/app/compare/comparison.module.css";
import { CompanyLogo } from "@/components/company-logo";
import { compareCompanyPriority } from "@/lib/company-priority";
import { Input } from "@/components/ui/input";
import {
  comparisonState, positionDate, positionLabel, sourceType,
  type ComparisonOrg, type ComparisonRow,
} from "@/lib/compare";
import type { Issue, Position } from "@/lib/evidence";

type Params = Record<string, string | null>;

// Keep the URL as the single source of truth, including after back/forward.
function update(changes: Params) {
  const url = new URL(window.location.href);
  for (const [name, value] of Object.entries(changes)) {
    if (value === null) url.searchParams.delete(name);
    else url.searchParams.set(name, value);
  }
  window.history.replaceState(null, "", url);
}

function CopyComparison({ open, selected }: { open: string | null; selected: ComparisonOrg[] }) {
  const [status, setStatus] = useState<"copied" | "manual" | null>(null);
  const [link, setLink] = useState("");
  async function copy() {
    const url = new URL(window.location.href);
    url.searchParams.set("orgs", selected.map((o) => o.slug).join(","));
    url.searchParams.set("open", open ?? "none");
    try {
      await navigator.clipboard.writeText(url.href);
      setStatus("copied");
      setTimeout(() => setStatus(null), 2200);
    } catch {
      setLink(url.href);
      setStatus("manual");
    }
  }
  return (
    <div className="relative text-right">
      <button type="button" onClick={copy}
        className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-primary underline-offset-3 hover:underline sm:text-[13px]">
        {status === "copied" ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
        <span aria-live="polite">
          {status === "copied" ? "Link copied" : <>Copy <span className="max-sm:sr-only">comparison </span>link</>}
        </span>
      </button>
      {status === "manual" && (
        <label className="absolute top-full right-0 z-20 w-60 rounded-lg border bg-background p-3 text-left text-xs shadow-sm">
          Select and copy this comparison link
          <Input className="mt-2" readOnly value={link} onFocus={(e) => e.target.select()} onBlur={() => setStatus(null)} />
        </label>
      )}
    </div>
  );
}

function OrganizationPicker({ orgs, selected }: { orgs: ComparisonOrg[]; selected: ComparisonOrg[] }) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(false);
  const needle = query.toLowerCase().trim();
  const matches = orgs.filter((o) => `${o.name} ${o.slug}`.toLowerCase().includes(needle));
  if (!needle) matches.sort((a, b) => compareCompanyPriority(a.slug, b.slug));
  const toggle = (org: ComparisonOrg) => {
    const next = selected.includes(org) ? selected.filter((o) => o !== org) : [...selected, org];
    update({ orgs: next.map((o) => o.slug).join(",") });
    setQuery("");
    setActive(false);
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative w-full sm:w-60" onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setActive(false);
      }} onKeyDown={(e) => { if (e.key === "Escape") setActive(false); }}>
        <Search className="pointer-events-none absolute top-2.5 left-3 text-muted-foreground" size={16} aria-hidden />
        <Input value={query} type="search" onChange={(e) => { setQuery(e.target.value); setActive(true); }}
          onFocus={() => setActive(true)} onClick={() => setActive(true)}
          onKeyDown={(e) => { if (e.key === "Enter" && needle && matches[0]) toggle(matches[0]); }}
          placeholder="Search organizations" aria-label="Search organizations to compare"
          aria-controls={active ? "comparison-organizations" : undefined}
          className="h-9 pl-9" />
        {active && (
          <ul id="comparison-organizations" aria-label="Organizations"
            className="absolute top-full left-0 z-20 mt-1 max-h-64 w-full divide-y overflow-y-auto overscroll-contain rounded-lg border bg-background shadow-md sm:w-96">
            {matches.length ? matches.map((org) => (
              <li key={org.slug}>
                <button type="button" onClick={() => toggle(org)} aria-pressed={selected.includes(org)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-muted">
                  <CompanyLogo slug={org.logo} name={org.name} />
                  <span className="min-w-0 grow text-[13px] font-medium">{org.name}
                    <span className="block text-xs font-normal text-muted-foreground">
                      {org.count} {org.count === 1 ? "position" : "positions"}
                    </span>
                  </span>
                  <span className="text-xs text-primary">{selected.includes(org) ? "Remove" : "Add"}</span>
                </button>
              </li>
            )) : <li className="p-3 text-sm text-muted-foreground">No matching organizations.</li>}
          </ul>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {selected.map((org) => (
          <button key={org.slug} type="button" onClick={() => toggle(org)} aria-label={`Remove ${org.name}`}
            className="inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-md bg-muted px-2.5 py-1 text-left text-xs font-medium hover:text-primary">
            {org.name}<X size={12} aria-hidden className="shrink-0 text-muted-foreground" />
          </button>
        ))}
      </div>
    </div>
  );
}

function Pill({ position }: { position: Position }) {
  return <span className={styles.pill} data-stance={position.stance}>{positionLabel(position)}</span>;
}

function Citation({ position, detail, org }: { position: Position; detail: boolean; org: ComparisonOrg }) {
  return (
    <div className="space-y-1 text-xs leading-5 text-muted-foreground">
      <p>{sourceType(position, org.company)} · {positionDate(position.sources[0].date || position.date)}</p>
      {position.sources.slice(0, detail ? undefined : 1).map((source) => (
        <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer"
          className="block font-semibold text-primary underline-offset-2 hover:underline">
          {source.kind === "news" && source.publisher ? source.publisher : source.title || source.publisher || "Read source"}
          <ArrowUpRight className="ml-0.5 inline align-text-top" size={13} aria-hidden />
        </a>
      ))}
      {detail && position.quote && (
        <blockquote className="mt-2 border-l-2 border-border pl-3 text-[13px] text-foreground">
          “{position.quote}”
          {position.speaker && <span className="text-muted-foreground"> — {position.speaker}</span>}
        </blockquote>
      )}
    </div>
  );
}

function Evidence({ row, details }: { row: ComparisonRow; details: boolean }) {
  const more = row.cells.some((c) => c.position.quote || c.history.length || c.position.sources.length > 1);
  return (
    <div id={`proof-${row.id}`} className="mb-4 space-y-2 text-left wrap-anywhere">
      {row.cells.length > 0 && (
        <div className={`${styles.proof} grid gap-px overflow-hidden rounded-lg ${row.cells.length > 1 ? "sm:grid-cols-2" : ""}`}>
          {row.cells.map(({ org, position, history }) => (
            <article key={org.slug} className="flex min-w-0 flex-col items-start gap-2 p-4 max-sm:not-first:border-t sm:p-5 sm:even:border-l sm:nth-[n+3]:border-t">
              <h3 className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[15px] font-bold tracking-[-0.01em]">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <CompanyLogo slug={org.logo} name={org.name} className="size-6" />
                  {org.href ? <Link href={org.href} className="underline-offset-3 hover:underline">{org.name}</Link> : org.name}
                </span>
                <Pill position={position} />
              </h3>
              <p className="text-sm leading-[1.55] text-pretty">{position.summary}</p>
              <div className={details ? "pt-1" : "mt-auto pt-1"}>
                <Citation position={position} detail={details} org={org} />
              </div>
              {details && history.map((previous, i) => (
                <div key={i} className="mt-2 w-full space-y-2 border-t pt-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground">
                    {previous.date === position.date ? "Same date" : "Earlier statement"} <Pill position={previous} />
                  </div>
                  <p className="text-sm leading-[1.55]">{previous.summary}</p>
                  <Citation position={previous} detail org={org} />
                </div>
              ))}
            </article>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs leading-5">
        {more && <button type="button" aria-expanded={details} onClick={() => update({ details: details ? null : "1" })}
          className="min-h-7 font-semibold text-primary underline-offset-3 hover:underline">
          {details ? "Hide" : "Show"} quotes and history
        </button>}
        {!!row.missing.length && (
          <p className="text-muted-foreground">No position found for {row.missing.map((o) => o.name).join(", ")}.</p>
        )}
      </div>
    </div>
  );
}

function Chevron({ expanded }: { expanded: boolean }) {
  return <ChevronDown size={17} aria-hidden className={`shrink-0 text-primary ${expanded ? "rotate-180" : ""}`} />;
}

function toggleEvidence(row: ComparisonRow, expanded: boolean) {
  update({ open: expanded ? "none" : row.id, details: null });
}

function Question({ row, expanded, details }: { row: ComparisonRow; expanded: boolean; details: boolean }) {
  const names = row.cells.map((cell) => cell.org.name);
  const summary = names.length > 2 ? names.slice(0, 2).join(", ") + " +" + (names.length - 2) : names.join(" & ");
  return (
    <section className="border-t" id={`question-${row.id}`}>
      <h2>
        <button type="button" aria-expanded={expanded} aria-controls={expanded ? `proof-${row.id}` : undefined}
          onClick={() => toggleEvidence(row, expanded)}
          className="group flex w-full scroll-mt-20 items-center justify-between gap-3 py-4 text-left">
          <span>
            <span className="block text-[16px] leading-snug font-[675] tracking-[-0.018em] text-pretty underline-offset-3 group-hover:underline sm:text-[17px]">
              {row.question}
            </span>
            <span className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[13px] leading-5 text-muted-foreground">
              <span className="font-semibold text-primary">{row.kind}</span>
              <span>{row.title}{summary && " · " + summary}</span>
            </span>
          </span>
          <Chevron expanded={expanded} />
        </button>
      </h2>
      {expanded && <Evidence row={row} details={details} />}
    </section>
  );
}

function Matrix({ rows, selected, open, details }: {
  rows: ComparisonRow[]; selected: ComparisonOrg[]; open: string | null; details: boolean;
}) {
  return (
    <table className={styles.matrix} data-long={selected.length > 7}>
      <caption className="sr-only">AI policy positions by organization</caption>
      <thead>
        <tr>
          <th scope="col">Issue</th>
          {selected.map((org) => (
            <th key={org.slug} scope="col">
              <span className="inline-flex max-w-full flex-wrap items-center justify-center gap-x-1 gap-y-0.5">
                <CompanyLogo slug={org.logo} name={org.name} className="size-6" />
                {org.name}
              </span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const expanded = row.id === open;
          const disclosure = {
            "aria-expanded": expanded,
            "aria-controls": expanded ? `proof-${row.id}` : undefined,
            onClick: () => toggleEvidence(row, expanded),
          };
          return (
            <Fragment key={row.id}>
              <tr className={styles.summary} id={`question-${row.id}`}>
                <th scope="row">
                  <button type="button" {...disclosure}>
                    {row.title} <Chevron expanded={expanded} />
                  </button>
                </th>
                {selected.map((org) => {
                  const position = row.cells.find((cell) => cell.org.slug === org.slug)?.position;
                  return position ? (
                    <td key={org.slug}>
                      <button type="button" {...disclosure} aria-label={`${org.name} · ${positionLabel(position)} · ${row.title}`}>
                        <span className={styles.inlineName}>{org.name}</span><Pill position={position} />
                      </button>
                    </td>
                  ) : (
                    <td key={org.slug} className={styles.missing}>
                      <span aria-hidden className="text-muted-foreground/50">—</span>
                      <span className="sr-only">No documented position</span>
                    </td>
                  );
                })}
              </tr>
              {expanded && (
                <tr>
                  <td colSpan={selected.length + 1}>
                    <h2 className="mb-3 text-left text-sm text-muted-foreground">
                      {row.question} <span className="font-semibold text-primary">{row.kind}</span>
                    </h2>
                    <Evidence row={row} details={details} />
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

const viewOptions = [["questions", "By question"], ["table", "By company"]] as const;
const filterOptions = [["all", "All issues"], ["differences", "Differences"], ["direct", "Direct disagreements"]] as const;

function Switcher({ options, value, label, change }: {
  options: ReadonlyArray<readonly [string, string]>;
  value: string;
  label: string;
  change: (key: string) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex items-stretch rounded-lg bg-muted p-1">
      {options.map(([id, text]) => (
        <button type="button" key={id} aria-pressed={id === value} onClick={() => change(id)}
          className="min-h-8 rounded-md px-1.5 text-xs leading-4 font-semibold text-muted-foreground hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-xs min-[360px]:px-2 sm:px-3 sm:text-[13px]">
          {text}
        </button>
      ))}
    </div>
  );
}

export function CompareBoard({ orgs, issues, positions }: {
  orgs: ComparisonOrg[]; issues: Issue[]; positions: Position[];
}) {
  const params = useSearchParams();
  const { selected, topics, scoped, filter, visible, open, showSparse, sparseCount, table, details } =
    useMemo(() => comparisonState(params, orgs, issues, positions), [params, orgs, issues, positions]);
  const requested = params.get("open");
  useLayoutEffect(() => {
    if (!open || (!details && requested !== open)) return;
    // Collapsing the previous row can move the next question above the viewport.
    const top = document.getElementById(`question-${open}`)?.getBoundingClientRect().top;
    const header = document.querySelector("header")?.getBoundingClientRect().height ?? 60;
    const columns = document.querySelector("main thead")?.getBoundingClientRect().height ?? 0;
    const inset = header + columns + 8;
    if (top != null && (top < inset || top > window.innerHeight - 150)) {
      window.scrollBy(0, top - inset);
    }
  }, [open, details, table, requested]);
  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-start sm:gap-3">
        <Switcher label="Comparison view" options={viewOptions} value={table ? "table" : "questions"}
          change={(view) => update({ view: view === "table" ? view : null })} />
        <div className="order-last flex max-sm:w-full sm:order-none">
          <Switcher label="Filter positions" options={filterOptions} value={filter}
            change={(value) => update({ filter: value === "all" ? null : value, open: null, details: null })} />
        </div>
        <div className="sm:ml-auto">
          <CopyComparison key={params.toString()} open={open} selected={selected} />
        </div>
      </div>

      <OrganizationPicker orgs={orgs} selected={selected} />
      {scoped && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {topics.map((t) => t.name).join(" · ")}
          <button type="button" className="font-semibold text-primary hover:underline"
            onClick={() => update({ issue: null, issues: null, filter: null, open: null, details: null })}>
            Show all issues
          </button>
        </div>
      )}

      {!selected.length || !visible.length ? (
        <div className="space-y-2 border-y py-6 text-sm">
          <p role="status" className="text-muted-foreground">
            {!selected.length ? "Choose organizations to compare." : !topics.length ? "No issues match this link."
              : filter === "direct" ? "No direct disagreements on the same proposal in this selection."
              : "No documented differences in this selection."}
          </p>
          <button type="button" onClick={() => update({
            filter: null, details: null, open: null, ...(!selected.length ? { orgs: null } : {}),
            ...(!topics.length ? { issue: null, issues: null } : {}),
          })} className="font-semibold text-primary hover:underline">
            {!selected.length ? "Restore default organizations" : "Show all positions"}
          </button>
        </div>
      ) : (
        <>
          {table ? <Matrix rows={visible} selected={selected} open={open} details={details} /> : (
            <div className="border-b">
              {visible.map((row) => <Question key={row.id} row={row} expanded={open === row.id} details={details} />)}
            </div>
          )}
          {sparseCount > 0 && (
            <button type="button" aria-expanded={showSparse} className="inline-flex min-h-9 items-center gap-2 text-left text-[13px] font-semibold text-primary hover:underline"
              onClick={() => update({ sparse: showSparse ? null : "1" })}>
              {showSparse ? "Hide" : "Show"} {sparseCount} {sparseCount === 1 ? "question" : "questions"} with fewer than two positions
              <Chevron expanded={showSparse} />
            </button>
          )}
        </>
      )}
    </div>
  );
}

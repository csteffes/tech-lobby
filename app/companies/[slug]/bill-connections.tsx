"use client";

import { ChevronDown, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BillTieRecord, connectionLabel, tieSummary } from "@/components/bill-ties";
import { billMatchesQuery, billSearchKey } from "@/lib/bill-search";
import type { ConnectedBill } from "@/lib/company-bill-ties";
import type { DirectoryFilters } from "@/lib/directory";
import { withQuery } from "@/lib/query";

const groups = ["Bill activity", "Via a nonprofit", "Lawmaker only"] as const;
const pageSize = 25;

function matches(bill: ConnectedBill, query: string) {
  if (!query) return true;
  if (/^(?:hr|s|[hs](?:j|con)?res)\d+$/.test(query)) return bill.slug === query;
  return billMatchesQuery(bill, query) || bill.sponsor.toLowerCase().includes(query) ||
    bill.records.some(r => [connectionLabel(r), r.role, r.text].some(text => text?.toLowerCase().includes(query)));
}

function ConnectionRow({ bill, href, open, toggle }: {
  bill: ConnectedBill; href: string; open: boolean; toggle: () => void;
}) {
  const { kinds, count } = tieSummary(bill.records);
  const id = "connections-" + bill.slug;
  return (
    <li>
      <div className="grid grid-cols-1 items-center gap-x-3 py-3 md:grid-cols-[1.35fr_1fr] md:gap-x-8 md:px-3">
        <div className="min-w-0">
          <Link href={href} prefetch={false} className="font-semibold underline-offset-2 hover:text-primary hover:underline">
            {bill.title}
          </Link>
          <p className="mt-1 text-xs leading-5 text-muted-foreground sm:text-[13px]">
            <span className="font-medium">{bill.label}</span>{bill.sponsor && " · " + bill.sponsor} · {bill.stage}
          </p>
        </div>
        <button type="button" aria-expanded={open} aria-controls={id} onClick={toggle}
          className="group flex min-h-11 items-center justify-between gap-2 text-left text-[13px] hover:text-primary">
          <span className="max-md:text-xs max-md:leading-5">
            <span className="font-medium md:block">{groups[bill.group]}</span>
            <span className="leading-5 text-muted-foreground md:mt-1 md:block"><span className="md:hidden"> · </span>{kinds}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-primary sm:gap-2 sm:text-[13px]">
            {count} {count === 1 ? "source" : "sources"}<span className="sr-only"> for {bill.label}</span>
            <ChevronDown aria-hidden className="size-4 transition-transform group-aria-expanded:rotate-180 motion-reduce:transition-none" />
          </span>
        </button>
      </div>
      <div id={id} hidden={!open} className="mb-3 divide-y rounded-md bg-muted/60 px-3 sm:px-5">
        {open && bill.records.map((record, i) => <BillTieRecord key={i} record={record} showAllSources />)}
      </div>
    </li>
  );
}

export function BillConnections({ slug, rows, filters, congressLabel }: {
  congressLabel: string;
  slug: string; rows: ConnectedBill[]; filters?: DirectoryFilters;
}) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<number | null>(null);
  const [limit, setLimit] = useState(pageSize);
  const [expanded, setExpanded] = useState(new Set<string>());
  const search = billSearchKey(query);
  const found = rows.filter(row => matches(row, search));
  const selected = found.filter(row => group === null || row.group === group);
  const resolutions = selected.filter(row => row.type.endsWith("res")).length;
  const bills = selected.length - resolutions;
  const visible = selected.slice(0, limit);
  const allOpen = selected.every(row => expanded.has(row.slug));
  function toggle(items: ConnectedBill[], open: boolean) {
    const next = new Set(expanded);
    for (const item of items) {
      if (open) next.add(item.slug);
      else next.delete(item.slug);
    }
    setExpanded(next);
    if (items.length > limit) setLimit(items.length);
  }
  const categories = groups.flatMap((title, id) => rows.some(row => row.group === id) ? [{ title, id }] : []);
  return (
    <section id="bill-connections" aria-labelledby="bill-connections-title" className="min-w-0 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="home-heading" id="bill-connections-title">Bill connections</h2>
        <span className="text-xs text-muted-foreground">{congressLabel} · All reporting periods</span>
      </div>
      {!rows.length ? (
        <p className="mt-2 text-muted-foreground">We found no bill connections in the records reviewed. Coverage is selective.</p>
      ) : <>
        <p className="mt-1.5 max-w-3xl leading-5 text-muted-foreground">
          {categories.length === 1 && categories[0].id === 2
            ? "We found financial ties involving sponsors or co-leads, with no direct bill activity in the records reviewed."
            : "We count each measure once. A lobbying report or endorsement puts it under Bill activity, even if it also has indirect ties."}
          {" "}Select a source count to see every connection.
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          {categories.length > 1 && (
            <div className="grid w-full grid-cols-2 gap-x-3 sm:flex sm:w-auto sm:flex-wrap sm:gap-x-6" role="group" aria-label="Connection type">
              {[{ title: "All", id: null }, ...categories].map(({ title, id }) => (
                <button key={title} type="button" aria-pressed={group === id}
                  onClick={() => { setGroup(id); setLimit(pageSize); }}
                  className="min-h-10 w-fit border-b-2 border-transparent text-left text-[13px] font-medium text-muted-foreground hover:text-foreground aria-pressed:border-primary aria-pressed:text-primary">
                  {title} <span className="ml-0.5 tabular-nums">{id === null ? found.length : found.filter(row => row.group === id).length}</span>
                </button>
              ))}
            </div>
          )}
          {rows.length >= 8 && <label className="flex h-10 min-w-0 items-center gap-2 rounded-md border border-input px-3 focus-within:border-primary max-sm:w-full sm:w-72">
            <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <input type="search" aria-label="Search bills, sponsors and connections" placeholder="Bill, sponsor or connection"
              className="min-w-0 flex-1 bg-transparent text-base placeholder:text-muted-foreground focus-visible:outline-none sm:text-sm"
              value={query} onChange={e => { setQuery(e.target.value); setLimit(pageSize); }} />
          </label>}
        </div>
        <div className="my-2 flex min-h-10 items-center justify-between gap-2 rounded-md bg-muted px-3 text-xs font-medium text-muted-foreground">
          <span role="status">
            {visible.length < selected.length && `Showing ${visible.length} of ${selected.length} · `}
            {(!resolutions || bills > 0) && `${bills} ${bills === 1 ? "bill" : "bills"}`}
            {bills > 0 && resolutions > 0 && " and "}
            {resolutions > 0 && `${resolutions} ${resolutions === 1 ? "resolution" : "resolutions"}`}
          </span>
          {selected.length > 1 && <button type="button" className="home-link min-h-10 shrink-0" onClick={() => toggle(selected, !allOpen)}>
            {allOpen ? "Collapse all" : "Expand all"}
          </button>}
        </div>
        {!selected.length && <p className="py-3">No matching bills.{" "}
          <button type="button" className="home-link" onClick={() => { setGroup(null); setQuery(""); setLimit(pageSize); }}>Clear filters</button>
        </p>}
        <ul className="divide-y">
          {visible.map(bill => (
            <ConnectionRow key={bill.slug} bill={bill} open={expanded.has(bill.slug)}
              href={withQuery("/bills/" + bill.slug, { ...filters, client: slug })}
              toggle={() => toggle([bill], !expanded.has(bill.slug))} />
          ))}
        </ul>
        {visible.length < selected.length && (
          <button type="button" className="home-link min-h-11 w-full border-t" onClick={() => setLimit(selected.length)}>
            Show all {selected.length} {resolutions ? "measures" : "bills"}
          </button>
        )}
        <p className="mt-3 text-xs leading-5 text-muted-foreground">
          A connection alone doesn’t establish support or influence. The same financial record can appear on several bills. Amounts should not be added across bills.
        </p>
      </>}
    </section>
  );
}

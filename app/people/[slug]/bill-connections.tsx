"use client";

import { ArrowUpRight, ChevronDown, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BillTieMark, BillTieRecord, tieSummary } from "@/components/bill-ties";
import { CompanyPin } from "@/components/company-priority";
import { billMatchesQuery, billSearchKey } from "@/lib/bill-search";
import { compareCompanyPriority } from "@/lib/company-priority";
import type { MemberBill } from "@/lib/member-bill-ties";

const groups = ["Bill activity", "Via a nonprofit", "Lawmaker only"];
const columns = "grid grid-cols-[1fr_auto_1rem] items-center gap-x-2 md:grid-cols-[1fr_7rem_8rem_8rem_4rem_1rem] md:gap-x-4";
const previewSize = 5;
type Firm = MemberBill["firms"][number];
type Match = { bill: MemberBill; tie: Firm };
type Row = { slug: string; name: string; matches: Match[]; counts: number[] };

function byFirm(bills: MemberBill[], query: string) {
  const firms = new Map<string, Row>();
  const exact = /^(?:hr|s)\d+$/.test(query);
  let total = 0;
  for (const bill of bills) {
    if (exact && bill.slug.split("-").at(-1) !== query) continue;
    const full = !query || billMatchesQuery(bill, query) || bill.sponsor.toLowerCase().includes(query);
    const matches = full ? bill.firms : bill.firms.filter(tie =>
      tie.name.toLowerCase().includes(query) || tie.slug.includes(query));
    if (matches.length) total++;
    for (const tie of matches) {
      const { slug, name, group } = tie;
      const row: Row = firms.get(slug) ?? { slug, name, matches: [], counts: [0, 0, 0] };
      row.matches.push({ bill, tie });
      row.counts[group]++;
      firms.set(slug, row);
    }
  }
  for (const row of firms.values()) {
    row.matches.sort((a, b) => a.tie.group - b.tie.group || b.bill.date.localeCompare(a.bill.date));
  }
  const rows = [...firms.values()].sort((a, b) =>
    a.matches[0].tie.group - b.matches[0].tie.group || compareCompanyPriority(a.slug, b.slug) ||
    b.counts[0] - a.counts[0] || b.matches.length - a.matches.length || a.name.localeCompare(b.name, "en"));
  return { rows, total };
}

function BillEvidence({ bill, tie }: Match) {
  const { kinds, count } = tieSummary(tie.records);
  return (
    <li className="py-3">
      <Link href={"/bills/" + bill.slug + "#tech-ties"} prefetch={false} className="home-link">
        {bill.label} · {bill.title}
      </Link>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-3 text-xs leading-5 text-muted-foreground">
        <a href={bill.roleUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 hover:underline">
          {bill.sponsored ? "Sponsored" : "Cosponsored"} {bill.day}
          <ArrowUpRight size={12} aria-hidden /><span className="sr-only"> on Congress.gov</span>
        </a>
        {!bill.sponsored && bill.sponsor && <span>Sponsor · {bill.sponsor}</span>}
        {bill.vehicle && <span>Larger bill with AI provisions</span>}
      </div>
      <details className="group/evidence">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-1 text-[13px] [&::-webkit-details-marker]:hidden">
          <span><strong className="font-medium">{groups[tie.group]}</strong>
            <span className="text-muted-foreground"> · {kinds}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1 font-medium text-primary">
            {count} {count === 1 ? "source" : "sources"}<span className="sr-only"> for {bill.label} and {tie.name}</span>
            <ChevronDown aria-hidden className="size-4 group-open/evidence:rotate-180" />
          </span>
        </summary>
        <div className="divide-y border-t">
          {tie.records.map((record, i) => <BillTieRecord key={i} record={record} showAllSources />)}
        </div>
      </details>
    </li>
  );
}

function FirmRow({ row }: { row: Row }) {
  const [open, setOpen] = useState(false);
  const { name, slug, counts, matches } = row;
  const id = "member-bills-" + slug;
  return (
    <li>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}
        className={columns + " group min-h-14 w-full py-2 text-right hover:text-primary aria-expanded:text-primary"}>
        <span className="flex min-w-0 items-center gap-2 text-left font-semibold">
          <BillTieMark slug={slug} name={name} />{name}<CompanyPin slug={slug} />
        </span>
        {groups.map((label, i) => (
          <span key={label} className="hidden md:block">
            <span className="sr-only">{label} </span>{counts[i] || "—"}
          </span>
        ))}
        <strong>{matches.length}<span className="max-md:font-medium md:sr-only">{matches.length === 1 ? " bill" : " bills"}</span></strong>
        <ChevronDown aria-hidden className="size-4 text-muted-foreground group-aria-expanded:rotate-180" />
        <span className="col-span-3 flex flex-wrap gap-x-3 pl-10 text-left text-xs text-muted-foreground md:hidden">
          {groups.map((label, i) => counts[i] > 0 && <span key={label}>{label} {counts[i]}</span>)}
        </span>
      </button>
      <div id={id} hidden={!open} className="mb-3 rounded-md bg-muted/60 px-3 sm:ml-10 sm:px-5">
        {open && <>
          <ul className="divide-y">
            {matches.map(match => <BillEvidence key={match.bill.slug} {...match} />)}
          </ul>
          <Link href={"/companies/" + slug + "?tab=bills"} prefetch={false}
            className="home-link flex min-h-11 items-center border-t">All bill connections for {name} →</Link>
        </>}
      </div>
    </li>
  );
}

export function MemberBillConnections({ member, rows, congressLabel }: { member: string; rows: MemberBill[]; congressLabel: string }) {
  const [query, setQuery] = useState("");
  const [role, setRole] = useState<boolean | null>(null);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => {
    if (window.location.hash === "#bill-connections" && window.scrollY === 0) {
      document.getElementById("bill-connections")?.scrollIntoView();
    }
  }, []);
  const connected = rows.filter(row => row.firms.length);
  const scope = rows.every(row => row.sponsored) ? "sponsored"
    : rows.every(row => !row.sponsored) ? "cosponsored" : "sponsored or cosponsored";
  const sponsored = connected.filter(row => row.sponsored).length;
  const cosponsored = connected.length - sponsored;
  const tabs = [
    { label: "All", value: null, count: connected.length },
    { label: "Sponsored", value: true, count: sponsored },
    { label: "Cosponsored", value: false, count: cosponsored },
  ];
  const selected = connected.filter(row => role === null || row.sponsored === role);
  const { rows: firms, total } = byFirm(selected, billSearchKey(query));
  const visible = showAll ? firms : firms.slice(0, previewSize);
  return (
    <section id="bill-connections" aria-labelledby="bill-connections-title"
      className="min-w-0 border-t pt-4 text-sm tabular-nums [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="bill-connections-title" className="home-heading">Bill connections</h2>
        <span className="text-xs text-muted-foreground">{congressLabel} · All reporting periods</span>
      </div>
      {!connected.length ? (
        <p className="mt-1.5 text-muted-foreground">{rows.length
          ? "We found no documented tech or venture firm connections for the bills this member sponsored or cosponsored."
          : "This member hasn’t sponsored or cosponsored any of the AI bills we track."}</p>
      ) : <>
        <p className="mt-1.5 leading-5 text-muted-foreground">
          We found tech company or venture firm ties to {connected.length === rows.length ? connected.length : connected.length + " of " + rows.length} {rows.length === 1 ? "bill" : "bills"} {member} {scope}.
          {" "}Select a firm to see the bills and sources.
        </p>
        <p className="mt-1 leading-5 text-muted-foreground">
          Financial records can involve a different lawmaker. A connection alone doesn’t establish support or influence.
        </p>
        <div className="my-3 flex flex-wrap items-center justify-between gap-2">
          {sponsored > 0 && cosponsored > 0 && <div role="group" aria-label="Member’s role" className="flex flex-wrap gap-x-4 sm:gap-x-6">
            {tabs.map(tab => (
              <button type="button" key={tab.label} aria-pressed={role === tab.value}
                className="min-h-11 border-b-2 border-transparent text-[13px] font-medium text-muted-foreground hover:text-foreground aria-pressed:border-primary aria-pressed:text-primary"
                onClick={() => { setRole(tab.value); setShowAll(false); }}>
                {tab.label} {tab.count}
              </button>
            ))}
          </div>}
          <label className="flex h-10 min-w-0 items-center gap-2 rounded-md border border-input px-3 focus-within:border-primary max-sm:w-full sm:w-72">
            <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <input type="search" aria-label="Search firms, bills and sponsors" placeholder="Firm, bill or sponsor"
              value={query} onChange={e => { setQuery(e.target.value); setShowAll(false); }}
              className="min-w-0 flex-1 bg-transparent text-base placeholder:text-muted-foreground focus-visible:outline-none sm:text-sm" />
          </label>
        </div>
        <div className={columns + " min-h-10 rounded-md bg-muted px-3 text-right text-xs font-medium text-muted-foreground md:px-0"}>
          <span role="status" className="col-span-3 text-left md:col-span-1 md:pl-3">
            {visible.length < firms.length && visible.length + " of "}{firms.length} {firms.length === 1 ? "firm" : "firms"} · {total} {total === 1 ? "bill" : "bills"}
          </span>
          {groups.map(label => <span className="hidden md:block" key={label}>{label}</span>)}
          <span className="hidden md:block">Bills</span>
        </div>
        {!firms.length && <p className="py-3">No matches.{" "}
          <button type="button" className="home-link" onClick={() => { setQuery(""); setRole(null); }}>Clear filters</button>
        </p>}
        <ul className="divide-y">
          {visible.map(row => <FirmRow key={row.slug} row={row} />)}
        </ul>
        {firms.length > previewSize && <button type="button" onClick={() => setShowAll(!showAll)}
          className="home-link min-h-11 w-full border-t">{showAll ? "Show fewer firms" : "Show all " + firms.length + " firms"}</button>}
        <p className="mt-2 text-xs leading-5 text-muted-foreground">
          Each bill counts once per firm. Lobbying or endorsement takes precedence over nonprofit and lawmaker ties.
          {" "}The same financial record can appear on multiple bills.
          {rows.some(row => row.vehicle) && " Counts here include larger bills with AI provisions. A filing may cover another part of the bill."}
        </p>
      </>}
    </section>
  );
}

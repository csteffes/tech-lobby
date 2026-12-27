"use client";

import { ChevronDown, Search } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { CompanyLogo } from "@/components/company-logo";
import { PartyMark } from "@/components/party-mark";
import { billSearchText } from "@/lib/bill-search";
import { formatMoney } from "@/lib/format";
import type { PacPair } from "./home-pac";

const pageSize = 6;

export function pacPage(pairs: PacPair[], query: string, page: number) {
  const key = billSearchText(query);
  const matches = !query.trim() ? pairs : pairs.flatMap(pair => {
    const includes = (value: string) => Boolean(key) && billSearchText(value).includes(key);
    if (includes(pair.companyName) || includes(pair.sponsorName)) return [pair];
    const bills = pair.bills.filter(bill => includes(bill.title) || includes(bill.label));
    return bills.length ? [{ ...pair, bills }] : [];
  });
  const start = page * pageSize;
  return { rows: matches.slice(start, start + pageSize), start, total: matches.length };
}

function PairRow({ pair, cycle }: { pair: PacPair; cycle: number }) {
  return (
    <li className="grid items-center gap-x-4 gap-y-2 py-3 text-sm leading-5 [overflow-wrap:anywhere] md:grid-cols-[1fr_1.55fr_1fr_1.15fr]">
      <Link className="flex items-center gap-2 font-bold hover:text-primary" href={"/companies/" + pair.companySlug}>
        <CompanyLogo slug={pair.companySlug} name={pair.companyName} />{pair.companyName}
      </Link>
      <ul className="space-y-2">
        {pair.bills.map(bill => (
          <li key={bill.slug}>
            <Link className="font-semibold hover:text-primary" href={"/bills/" + bill.slug + "#lobbying"}>
              {bill.title} <span className="text-xs font-normal text-muted-foreground">{bill.label}</span>
            </Link>
            <div className="text-xs leading-5 text-muted-foreground">
              {bill.reportCount} {bill.reportCount === 1 ? "report" : "reports"} · {bill.quarterCount} {bill.quarterCount === 1 ? "quarter" : "quarters"}
              {bill.pacTiming && <strong className="block font-semibold text-foreground">Latest gift {bill.pacTiming}</strong>}
              <div className="flex flex-wrap gap-x-4 font-medium text-primary">
                <Link className="inline-flex items-center hover:underline pointer-coarse:min-h-11" href={"/bills/" + bill.slug + "#evidence-timeline"}>
                  Timeline<span className="sr-only"> for {bill.label}</span> →
                </Link>
                <a className="inline-flex items-center hover:underline pointer-coarse:min-h-11" title={bill.reportLabel} target="_blank" rel="noopener noreferrer" href={bill.reportUrl}>
                  LD-2 filing<span className="sr-only"> for {pair.companyName} on {bill.label}</span> ↗
                </a>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <Link className="flex items-baseline gap-1.5 font-semibold hover:text-primary" href={"/people/" + pair.sponsorSlug}>
        <PartyMark party={pair.sponsorParty} decorative />
        <span><span className="md:sr-only">Sponsor · </span>{pair.sponsorName} <span className="font-normal text-muted-foreground">({pair.seat})</span></span>
      </Link>
      <div>
        <a className="font-bold text-primary hover:underline" target="_blank" rel="noopener noreferrer" href={pair.pacUrl}>
          {formatMoney(pair.pacAmount)} <span className="font-normal md:sr-only">from the affiliated PAC · {cycle} cycle</span>{" "}
          <span className="text-xs font-medium">FEC records<span className="sr-only"> for {pair.companyName} and {pair.sponsorName}</span> ↗</span>
        </a>
        <p className="text-xs leading-5 text-muted-foreground">Latest gift {pair.pacLast}</p>
      </div>
    </li>
  );
}

export function HomePacList({ pairs, cycle }: { pairs: PacPair[]; cycle: number }) {
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const controls = useRef<HTMLDivElement>(null);
  const examples = pairs.filter(p => p.featured).map(p => ({ ...p, bills: p.bills.slice(0, 1) }));
  const { rows, start, total } = pacPage(expanded ? pairs : examples, query, page);

  function changePage(next: number) {
    setPage(next);
    controls.current?.focus({ preventScroll: true });
    controls.current?.scrollIntoView({ block: "start" });
  }

  return (
    <>
      <div ref={controls} tabIndex={-1} className="mt-2 flex scroll-mt-20 flex-wrap items-center gap-x-5 gap-y-1 border-t pt-4">
        <label className="flex h-11 w-full items-center gap-2 rounded-md border border-input bg-background px-3 sm:max-w-72">
          <Search size={15} aria-hidden className="shrink-0 text-muted-foreground" />
          <input className="min-w-0 flex-1 text-base sm:text-sm" type="search" value={query}
            aria-label="Filter pairs by company, sponsor or bill" placeholder="Company, sponsor or bill"
            onChange={event => { setQuery(event.target.value); setExpanded(true); setPage(0); }} />
        </label>
        <button type="button" aria-expanded={expanded} aria-controls="campaign-pairs"
          className="home-link group inline-flex min-h-11 items-center gap-1"
          onClick={() => { setQuery(""); setPage(0); setExpanded(!expanded); }}>
          {expanded ? "Show examples" : "Explore all " + pairs.length + " pairs"}
          <ChevronDown size={15} aria-hidden className="group-aria-expanded:rotate-180" />
        </button>
        <span role="status" className="text-xs leading-7 text-muted-foreground sm:ml-auto">
          {expanded && total > pageSize && <>{start + 1}–{start + rows.length} of </>}
          {expanded && (total ? total + (total === 1 ? " pair" : " pairs") : "No matching pairs")}
        </span>
      </div>
      <div id="campaign-pairs">
        {total > 0 && <p className="mb-2 text-xs leading-5 text-muted-foreground">
          {expanded ? "Each PAC total covers one company and sponsor, even when several bills match."
            : "Examples favor the most quarters of lobbying, then the most reports, with a different company and sponsor each time."}
        </p>}
        {rows.length > 0 ? (
          <>
            <div className="hidden grid-cols-[1fr_1.55fr_1fr_1.15fr] gap-4 py-2 text-xs text-muted-foreground md:grid">
              <span>Company</span><span>Bills named in lobbying reports</span><span>Bill sponsor</span><span>Affiliated PAC · {cycle} cycle</span>
            </div>
            <ul className="divide-y border-y">
              {rows.map(pair => <PairRow key={pair.companySlug + "/" + pair.sponsorSlug} pair={pair} cycle={cycle} />)}
            </ul>
          </>
        ) : <button type="button" className="home-link min-h-10" onClick={() => setQuery("")}>Clear search</button>}
        {total > pageSize && (
          <nav aria-label="Company and sponsor pairs" className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <button type="button" className="home-link min-h-11 disabled:text-muted-foreground disabled:no-underline"
              disabled={!page} onClick={() => changePage(page - 1)}>← Previous</button>
            <span>Page {page + 1} of {Math.ceil(total / pageSize)}</span>
            <button type="button" className="home-link min-h-11 disabled:text-muted-foreground disabled:no-underline"
              disabled={start + rows.length >= total} onClick={() => changePage(page + 1)}>Next →</button>
          </nav>
        )}
      </div>
    </>
  );
}

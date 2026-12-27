"use client";

import { ArrowUpRight, Plus, X } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState } from "react";
import { CompanyLogo } from "@/components/company-logo";
import { ExactValue } from "@/components/exact-value";
import type { DirectoryParams } from "@/lib/directory";
import { formatDateShort, formatMoney, formatRankedMoney } from "@/lib/format";
import { withQuery } from "@/lib/query";
import type { TrendCompany, TrendExplorer } from "@/lib/trend-explorer";
import { signedChange } from "@/lib/trend-map";
import type { TrendWindowId } from "@/lib/trends";
import "./trend-inspector.css";

type Props = {
  data: TrendExplorer;
  company: TrendCompany;
  peer: TrendCompany | null;
  onPeer: (slug: string | null) => void;
  context: DirectoryParams;
  window: TrendWindowId;
  priorLabel: string | null;
  currentLabel: string;
};

function count(n: number, noun: string) {
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}

function CompareButton({ data, company, peer, onPeer }: Pick<Props, "data" | "company" | "peer" | "onPeer">) {
  const [query, setQuery] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const needle = query?.trim().toLowerCase() ?? "";
  const named = new Set(company.bills);
  const matches = query === null ? [] : data.rows
    .filter(row => row.slug !== company.slug && row.slug !== peer?.slug)
    .filter(row => !needle || row.name.toLowerCase().includes(needle) || row.slug.includes(needle))
    .map(row => ({
      row,
      prefix: Number(row.name.toLowerCase().startsWith(needle)),
      shared: row.bills.filter(slug => named.has(slug)).length,
    }))
    .sort((a, b) => b.prefix - a.prefix || b.shared - a.shared);

  function close(slug?: string | null) {
    setQuery(null);
    trigger.current?.focus();
    if (slug !== undefined) onPeer(slug);
  }

  return (
    <>
      <div className="ti-top">
        <h2 className="font-heading font-extrabold">{peer ? "Compare companies" : "Company insights"}</h2>
        <div className="flex gap-1">
          <button type="button" ref={trigger} aria-expanded={query !== null} aria-controls={id}
            onClick={() => query === null ? setQuery("") : close()}>
            {query !== null ? "Cancel" : peer ? "Change" : <><Plus size={14} aria-hidden /> Compare</>}
          </button>
          {peer && <button type="button" aria-label="Remove comparison" onClick={() => close(null)}>
            <X size={15} aria-hidden />
          </button>}
        </div>
      </div>
      <div id={id} hidden={query === null} className="pt-2" onKeyDown={event => {
        if (event.key === "Escape") { event.preventDefault(); close(); }
      }}>
        {query !== null && <>
          <input type="search" autoFocus value={query} onChange={event => setQuery(event.currentTarget.value)}
            placeholder="Search all matching organizations" aria-label="Find another organization to compare"
            className="min-h-10 w-full rounded-md border px-2 text-sm max-md:text-base"
            onKeyDown={event => {
              if (event.key === "Enter" && needle && matches.length && !event.nativeEvent.isComposing) {
                event.preventDefault();
                close(matches[0].row.slug);
              }
            }} />
          <p className="py-1.5 text-xs text-muted-foreground" role="status">
            {!matches.length ? "No matching organizations." : needle ? count(matches.length, "result")
              : matches[0].shared ? "Most bills in common" : "Highest spending"}
          </p>
          <div className="ti-options">
            {matches.slice(0, needle ? 40 : 8).map(({ row, shared }) => (
              <button type="button" key={row.slug} onClick={() => close(row.slug)}>
                <CompanyLogo slug={row.slug} name={row.name} className="size-5" />
                <span className="min-w-0 flex-1 font-semibold">{row.name}</span>
                <span className="text-xs text-muted-foreground">
                  {shared ? count(shared, "shared bill") : row.amount === null ? "Undisclosed" : formatRankedMoney(row.amount)}
                </span>
              </button>
            ))}
            {needle && matches.length > 40 && <p className="py-2 text-xs">Type more to narrow the results.</p>}
          </div>
        </>}
      </div>
    </>
  );
}

function CompanySummary({ row, href, prior }: { row: TrendCompany; href: string; prior: string | null }) {
  const label = { expenses: "Company expenses", income: "Outside firm fees", mixed: "Expenses and fees" }[row.basis];
  return (
    <div className="ti-summary">
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <Link href={href} className="ti-company">
          <CompanyLogo slug={row.slug} name={row.name} className="size-5" />
          <span>{row.name}</span>
        </Link>
        {row.rank !== null && <span className="text-xs text-muted-foreground">#{row.rank} in spending</span>}
      </div>
      <div className="mt-2 mb-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        {row.amount === null ? <strong className="text-base">Undisclosed</strong> : (
          <span className="ti-amount font-heading">
            <ExactValue detail={formatMoney(row.amount)}>{formatRankedMoney(row.amount)}</ExactValue>
          </span>
        )}
        {row.pct !== null && prior && (
          <span className="font-semibold">{signedChange(row.pct, true)} vs {prior}</span>
        )}
      </div>
      {row.amount !== null && <div className="text-muted-foreground">{label}</div>}
      <div className="mt-1 flex flex-wrap gap-x-2">
        <span>{count(row.bills.length, "bill")} named</span>
        <span>{count(row.filings.length, "filing")}</span>
      </div>
    </div>
  );
}

function SpendingHistory({ rows, periods }: { rows: TrendCompany[]; periods: TrendExplorer["periods"] }) {
  const [index, setIndex] = useState(periods.length - 1);
  const amounts = rows.flatMap(row => row.history);
  const max = Math.max(1, ...amounts.map(amount => amount ?? 0));
  return (
    <div className="ti-history">
      <h3 className="font-semibold">Lobbying across all issues</h3>
      <div className="flex flex-wrap gap-x-2 text-xs" aria-live="polite">
        <span>{periods[index].label}</span>
        {rows.map(row => (
          <strong key={row.slug}>{rows.length > 1 && row.name + " "}
            {row.history[index] === null ? "—" : formatMoney(row.history[index])}
          </strong>
        ))}
      </div>
      <div role="group" aria-label="Quarterly totals" className="ti-bars">
        {periods.map(({ id, label }, i) => (
          <button key={id} type="button" onClick={() => setIndex(i)} aria-pressed={index === i}
            aria-label={[label, ...rows.map(row => row.name + " " + (row.history[i] === null
              ? "no comparable amount" : formatMoney(row.history[i])))].join(", ")}>
            <span aria-hidden className="ti-column">
              {rows.map(row => {
                const value = row.history[i];
                return value === null || value === 0 ? <span key={row.slug}>{value === null ? "–" : "0"}</span> :
                  <i key={row.slug} style={{ height: `${100 * value / max}%` }} />;
              })}
            </span>
            <span className="ti-date">{label.replace(" 20", " ’")}</span>
          </button>
        ))}
      </div>
      {amounts.includes(null) && <p className="text-xs text-muted-foreground">– No comparable amount for that quarter.</p>}
    </div>
  );
}

function BillList({ slugs, bills, prior, previous }: {
  slugs: string[]; bills: TrendExplorer["bills"]; prior?: string | null; previous?: string[];
}) {
  // Keep each bill number independently linked, even when the titles match.
  const groups = new Map<string, string[]>();
  for (const slug of slugs) {
    const { title } = bills[slug];
    groups.set(title, [...(groups.get(title) ?? []), slug]);
  }
  return (
    <ul className="ti-bills">
      {[...groups].map(([title, ids]) => {
        const earlier = previous?.filter(slug => bills[slug].title === title && !ids.includes(slug));
        return (
          <li key={title}>
            {ids.map(slug => (
              <Link prefetch={false} href={`/bills/${slug}`} key={slug}>{bills[slug].label}</Link>
            ))}
            {title}
            {prior && !!earlier?.length && <p className="mt-1 text-muted-foreground">
              Same title in {prior} · {earlier.map(slug => (
                <Link prefetch={false} href={`/bills/${slug}`} key={slug}>{bills[slug].label}</Link>
              ))}
            </p>}
          </li>
        );
      })}
    </ul>
  );
}

function BillChanges({ company, peer, data, priorLabel, currentLabel, window }: Pick<Props, "company" | "peer" | "data" | "priorLabel" | "currentLabel" | "window">) {
  const earlier = company.priorBills;
  const compared = peer ? peer.bills : earlier ?? [];
  const main = company.bills.filter(slug => peer ? compared.includes(slug) : !compared.includes(slug));
  const others = company.bills.filter(slug => !main.includes(slug));
  const right = compared.filter(slug => !company.bills.includes(slug));
  const heading = peer ? count(main.length, "shared bill")
    : !earlier || !priorLabel ? `Bills named in ${currentLabel} · ${main.length}`
    : window === "yoy" ? `Named now but absent in ${priorLabel} · ${main.length}`
    : main.length ? `Newly named since ${priorLabel} · ${main.length}` : `No new bill numbers since ${priorLabel}`;
  const context = { bills: data.bills, prior: priorLabel, previous: peer ? undefined : earlier ?? [] };
  return (
    <>
      <div className="ti-lead">
        <h3 className="font-heading text-[15px] font-extrabold">{heading}</h3>
        <BillList slugs={main.slice(0, 3)} {...context} />
        {peer && main.length > 0 && <p className="mt-1 text-xs text-muted-foreground">Shared mentions alone don’t establish a common position.</p>}
      </div>
      {main.length > 3 && <details>
        <summary>{count(main.length - 3, peer ? "more shared bill" : "more bill number")}</summary>
        <BillList slugs={main.slice(3)} {...context} />
      </details>}
      {!!others.length && <details>
        <summary>{peer ? "Named only by " + company.name : "Also named in " + priorLabel} · {others.length}</summary>
        <BillList slugs={others} bills={data.bills} />
      </details>}
      {!!right.length && <details>
        <summary>{peer ? "Named only by " + peer.name : "Named in " + priorLabel + " only"} · {right.length}</summary>
        <BillList slugs={right} bills={data.bills} />
      </details>}
    </>
  );
}

function Filings({ row, bills }: { row: TrendCompany; bills: TrendExplorer["bills"] }) {
  if (!row.filings.length) return <p className="py-2 text-xs">No matching filings for {row.name}.</p>;
  return (
    <details>
      <summary>{row.name} filings · {row.filings.length}</summary>
      <ul className="ti-sources">
        {row.filings.map(f => (
          <li key={f.url}>
            <a href={f.url} target="_blank" rel="noreferrer">
              {f.registrant} <ArrowUpRight className="inline" aria-hidden size={14} />
              <span className="sr-only"> Open {f.period} filing in a new tab</span>
            </a>
            <p className="text-muted-foreground">{f.period} · {f.house && f.senate ? "House and Senate" :
              f.house ? "House" : f.senate ? "Senate" : "No chamber listed"}
              {f.date && " · Posted " + formatDateShort(f.date)}
            </p>
            {f.bills.length ? f.bills.map(slug => bills[slug].label).join(", ") : "No tracked bill named"}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function TrendInspector(props: Props) {
  const { data, company, peer, context, window, priorLabel } = props;
  const rows = peer ? [company, peer] : [company];
  const prior = window === "qoq" && priorLabel && priorLabel.slice(-4) === props.currentLabel.slice(-4)
    ? priorLabel.slice(0, 2) : priorLabel;
  return (
    <div className="trend-inspector">
      <CompareButton {...props} />
      <div className="ti-summaries" aria-live="polite">
        {rows.map(row => <CompanySummary key={row.slug} row={row} prior={prior}
          href={withQuery(`/companies/${row.slug}`, context)} />)}
      </div>
      <div key={peer?.slug ?? "single"}>
        <SpendingHistory rows={rows} periods={data.periods} />
        <BillChanges {...props} priorLabel={prior} />
        {rows.map(row => <Filings key={row.slug} row={row} bills={data.bills} />)}
      </div>
    </div>
  );
}

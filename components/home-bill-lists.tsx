"use client";

import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { BillTieMark, BillTiePanel } from "@/components/bill-ties";
import { PartyMark } from "@/components/party-mark";
import { formatMoney } from "@/lib/format";
import type { BillActivity, RecentBill } from "./home-bills";

const tabs = {
  lobbying: "Lobbying",
  nonprofits: "Via nonprofits",
  endorsements: "Endorsements",
};
type Group = keyof typeof tabs;

const tab = "-mb-px min-h-11 border-b-2 border-transparent font-semibold text-muted-foreground hover:text-primary aria-pressed:border-primary aria-pressed:text-primary";

function BillUpdate({ bill, action, cycle }: { bill: RecentBill; action: boolean; cycle: number }) {
  const href = "/bills/" + bill.slug;
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
        <Link href={href} className="font-bold text-primary hover:underline">{bill.label}</Link>
        <span>·</span>
        <span>{action ? bill.latest : bill.introduced}</span>
        {action && <span>· {bill.stage}</span>}
      </div>
      <h3 className="mt-1 font-heading text-[17px] leading-[1.27] font-bold tracking-[-0.02em] text-pretty">
        <Link className="hover:text-primary" href={href}>{bill.title}</Link>
      </h3>
      {action && bill.action && <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground" title={bill.action}>{bill.action}</p>}
      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[13px] leading-6 text-muted-foreground">
        {bill.sponsorSlug && (
          <Link href={"/people/" + bill.sponsorSlug} className="inline-flex items-center gap-1.5 hover:text-primary">
            <PartyMark party={bill.sponsorParty} decorative />
            <span className="sr-only">Sponsor </span>{bill.sponsorName} ({bill.seat})
          </Link>
        )}
        {bill.pacs.length > 0 && (
          <details className="group open:basis-full">
            <summary className="inline-flex min-h-7 cursor-pointer list-none items-center gap-1 text-xs font-semibold text-primary hover:underline [&::-webkit-details-marker]:hidden">
              Tech PAC gifts ({bill.pacs.length}) <ChevronDown aria-hidden size={14} className="group-open:rotate-180" />
            </summary>
            <div className="mt-1 rounded-md bg-slate-50 px-3 py-2 text-xs leading-5">
              <p>Tech PAC gifts to {bill.sponsorName}’s campaign in the {cycle} election cycle. {bill.pacs.every(p => p.before) ? "All listed gifts came before the bill’s introduction." : "Gifts may predate the bill."}</p>
              <ul className="my-1 divide-y">
                {bill.pacs.map(pac => (
                  <li key={pac.slug + pac.url}>
                    <a className="flex min-h-9 items-center justify-between gap-3 py-1.5 font-medium text-foreground hover:underline" href={pac.url} target="_blank" rel="noopener noreferrer">
                      <span className="inline-flex items-center gap-2"><BillTieMark slug={pac.slug} name={pac.name} />
                        <span>{pac.name} PAC<span className="block font-normal text-muted-foreground">Latest gift {pac.latest}</span></span>
                      </span>
                      <span className="shrink-0 text-primary">{formatMoney(pac.amount)} ↗<span className="sr-only"> FEC records</span></span>
                    </a>
                  </li>
                ))}
              </ul>
              <Link href={href + "#tech-ties"} className="home-link">All tech ties and sources →</Link>
            </div>
          </details>
        )}
      </div>
      {bill.clients.length > 0 && <Link href={href + "#tech-ties"} className="home-link inline-block py-1">
        In lobbying reports · {bill.clients.slice(0, 3).join(", ")}{bill.clients.length > 3 ? " +" + (bill.clients.length - 3) : ""} →
      </Link>}
    </li>
  );
}

function CompanyActivity({ bill, group }: { bill: BillActivity; group: Group }) {
  const [selection, choose] = useState<string | null>(null);
  const { firms, label, slug } = bill;
  const names = Object.fromEntries(firms.map(firm => [firm.slug, firm.name]));
  const slugs = firms.map(firm => firm.slug);
  const ties = { slugs, shown: slugs.slice(0, 3), group: group === "nonprofits" ? "Nonprofit" : "Bill" };
  const active = firms.find(firm => firm.slug === selection);
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <h4 className="font-heading text-[16px] leading-tight font-bold">
          <Link href={"/bills/" + slug} className="hover:text-primary">
            {bill.title} <span className="ml-1 whitespace-nowrap font-sans text-xs font-medium tracking-normal text-muted-foreground">{label}</span>
          </Link>
        </h4>
        <span className="text-xs font-semibold">{firms.length} {firms.length === 1 ? "company" : "companies"}
          {group === "lobbying" && <span className="font-normal text-muted-foreground"> · {bill.reports} reports</span>}
        </span>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        {firms.slice(0, 3).map(firm => (
          <button type="button" key={firm.slug} aria-expanded={selection === firm.slug} aria-controls={"ties-" + slug}
            className="inline-flex min-h-8 items-center gap-1.5 rounded font-medium hover:text-primary aria-expanded:text-primary [&>span:first-child]:size-6"
            onClick={() => choose(selection === firm.slug ? null : firm.slug)}>
            <BillTieMark slug={firm.slug} name={firm.name} /> {firm.name}
          </button>
        ))}
        {firms.length > 3 && (
          <button type="button" aria-controls={"ties-" + slug} aria-expanded={selection === "all"} aria-label={"+" + (firms.length - 3) + " more firms for " + label}
            className="min-h-8 min-w-8 font-semibold text-primary hover:underline" onClick={() => choose(selection === "all" ? null : "all")}>
            +{firms.length - 3}
          </button>
        )}
      </div>
      <div id={"ties-" + slug}>
        {active && group === "lobbying" && <p className="mt-1 text-xs text-muted-foreground">
          {active.name} · {active.reportCount} {active.reportCount === 1 ? "report" : "reports"} in {active.quarterCount} {active.quarterCount === 1 ? "quarter" : "quarters"}
        </p>}
        {selection && <BillTiePanel bill={bill} names={names} ties={ties} selection={selection} choose={choose}
          primaryKind={group === "lobbying" ? "Lobbying" : group === "nonprofits" ? "Nonprofit" : "Endorsement"} />}
      </div>
    </li>
  );
}

type Props = {
  newest: RecentBill[];
  action: RecentBill[];
  filed: RecentBill[];
  count: number;
  cycle: number;
  updated: string;
  coverage: string;
  groups: Record<Group, BillActivity[]>;
};

export function BillLists({ newest, action, filed, count, updated, cycle, coverage, groups }: Props) {
  const [order, setOrder] = useState<"newest" | "action" | "filed">("newest");
  const [group, setGroup] = useState<Group>("lobbying");
  const rows = { newest, action, filed }[order];
  return (
    <section id="bills" aria-labelledby="bills-title" className="min-w-0">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="bills-title" className="home-heading">AI bills in Congress</h2>
        <Link className="home-link" href="/bills?sort=date">All {count} bills →</Link>
      </div>
      <div className="mt-2 flex min-h-[52px] flex-wrap items-stretch gap-x-5 border-b text-sm max-[400px]:gap-x-4 max-[400px]:text-[13px]" role="group" aria-label="Bill dates">
        <button type="button" className={tab} aria-pressed={order === "newest"} onClick={() => setOrder("newest")}>Newest bills</button>
        <button type="button" className={tab} aria-pressed={order === "action"} onClick={() => setOrder("action")}>Latest action</button>
        <button type="button" className={tab} aria-pressed={order === "filed"} onClick={() => setOrder("filed")}>With filings</button>
        <span className="ml-auto self-center text-xs text-muted-foreground max-[530px]:hidden min-[960px]:max-[1080px]:hidden">Updated {updated}</span>
      </div>
      {order === "filed" && <p className="mt-2 text-xs leading-5 text-muted-foreground">
        Newest bills named in lobbying reports for tech companies or venture firms through {coverage}.
      </p>}
      <ul className="divide-y border-b" key={order}>
        {rows.map(bill => <BillUpdate key={bill.slug} bill={bill} action={order === "action"} cycle={cycle} />)}
      </ul>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">
        {rows.some(b => b.pending) && <>Bills introduced after {coverage} await lobbying reports. </>}
        PAC gifts to sponsors don’t show a company’s position on a bill.
      </p>
      <h3 className="home-heading mt-5">Company involvement</h3>
      <div className="flex gap-4 border-b text-[13px] max-[400px]:gap-3 max-[400px]:text-xs sm:gap-6 sm:text-sm" role="group" aria-label="Company involvement">
        {(Object.keys(tabs) as Group[]).map(key => (
          <button type="button" key={key} className={tab} aria-pressed={group === key} onClick={() => setGroup(key)}>{tabs[key]}</button>
        ))}
      </div>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">
        {group === "lobbying" && <>Bills named by the most tech companies and venture firms through {coverage}. Companies are ordered by quarters, then reports.</>}
        {group === "nonprofits" && "Bills with the most tech ties through nonprofits. A connection to a group doesn’t show that a firm funded its work on the bill."}
        {group === "endorsements" && "Bills with the most documented tech supporters. Select a company to see the public statement."}
      </p>
      <ul className="divide-y border-b">
        {groups[group].map(bill => <CompanyActivity key={group + bill.slug} bill={bill} group={group} />)}
      </ul>
    </section>
  );
}

"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Portrait } from "@/components/dashboard";
import { PartyMark } from "@/components/party-mark";
import { SourceLink } from "@/components/ui-bits";
import { ReceiptSources } from "@/components/receipt-sources";
import { formatDateShort } from "@/lib/format";
import type { FinancialNetwork, Funding, NetworkEntry } from "@/lib/financial-network";

const options = [
  ["direct", "Direct"], ["leadership", "Leadership"], ["parentPac", "Parent company"], ["outside", "Outside spending"],
] as const;
type View = typeof options[number][0];
const whole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const money = (n: number) => (Number.isInteger(n) ? whole : exact).format(n);
const summary = "flex min-h-11 cursor-pointer list-none items-center gap-2 hover:text-primary [&::-webkit-details-marker]:hidden";

function FundingPath({ path }: { path: Funding }) {
  return (
    <div className="text-xs leading-5 text-muted-foreground">
      <span className="font-medium text-foreground">{path.donor}</span> → {path.via ?? path.name}
      {path.via && path.transfer && <> → <ReceiptSources receipt={{ sourceUrl: path.transfer, sourceUrls: path.transferUrls }}>{path.name} transfer</ReceiptSources></>}
      <span className="block">Example receipt · <SourceLink href={path.source}>{money(path.amount)} on {formatDateShort(path.date)}</SourceLink>
        {path.via && " to " + path.via}
      </span>
    </div>
  );
}

export function Entry({ entry, paths }: { entry: NetworkEntry; paths: Funding[] }) {
  return (
    <div className="space-y-1 py-3 text-xs leading-5 text-muted-foreground">
      <div className="flex flex-wrap justify-between gap-x-3 font-semibold text-foreground">
        <span>{entry.name}</span><span>{money(entry.amount)}</span>
      </div>
      <p>{entry.detail}</p>
      <div className="flex flex-wrap gap-x-4">
        <SourceLink href={entry.source}>{entry.committeeId ? "Example spending filing" : "Original filing"}</SourceLink>
        {entry.recordsUrl && <SourceLink href={entry.recordsUrl}>{entry.correction
          ? "Authorized committee · " + entry.correction : "FEC spending records"}</SourceLink>}
      </div>
      {paths.filter(p => p.committeeId === entry.committeeId).map(p =>
        <FundingPath key={p.source + p.company} path={p} />)}
    </div>
  );
}

function About({ view, data }: { view: View; data: FinancialNetwork }) {
  const { slug, name, parent, pac } = data;
  if (view === "outside" && !data.paths.length) return <>We look for committees that reported gifts from {name} or its tracked executives.</>;
  if (view === "outside") return <>
    Committees linked to {[...new Set(data.paths.map(path => path.donor))].join(" and ")} through reported gifts.
    {" "}Rankings cover sitting members only. Amounts use regular Schedule E filings and can include spending before a gift. We can’t trace a donor’s dollars to a specific race.
  </>;
  if (view === "parentPac") return parent ? <>
    <SourceLink href={parent.source}>{parent.name} is the parent company</SourceLink>.{" "}
    {data.parentPac.count ? "Showing " + parent.name + " PAC contributions" +
      (parent.since ? " from " + formatDateShort(parent.since) + " onward" : "") + ". These checks count only under the parent."
      : "No separate parent PAC contributions matched sitting members in our records."}
  </> : <>We found no separate parent PAC for {name} in this cycle.</>;
  if (view === "leadership") return slug === "xai"
    ? <>Founder Elon Musk’s personal contributions across the full cycle. He listed SpaceX as his employer, including before the acquisition.</>
    : <>Personal gifts from tracked executives who listed {name} as their employer. These can overlap with gifts grouped by reported employer.</>;
  return pac ? <>Contributions from the <SourceLink href={pac.url}>{name} PAC</SourceLink> to members’ campaigns.</>
    : <>No separate {name} PAC is linked in our records. Executive gifts and outside spending are shown separately.</>;
}

function RankedList({ rows, paths, oppose }: {
  rows: FinancialNetwork["direct"]["rows"]; paths: Funding[]; oppose: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  return <>
    <ol className="divide-y border-y">
      {rows.slice(0, expanded ? undefined : 5).map(row => (
        <li key={row.id}>
          <details className="group/person">
            <summary className={summary + " min-h-15 py-2 group-open/person:text-primary sm:gap-4"}>
              <span className="w-5 shrink-0 text-xs text-muted-foreground">
                {row.tied && <><span aria-hidden>T</span><span className="sr-only">Tied at </span></>}{row.rank}
              </span>
              <Portrait id={row.id} name={row.name} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-sm font-semibold"><PartyMark party={row.party} />{row.name}</span>
                <span className="block text-xs text-muted-foreground">{row.seat}</span>
              </span>
              <span aria-hidden className="hidden h-1.5 w-[33%] overflow-hidden rounded-xs bg-muted sm:block">
                <span className={"block h-full rounded-xs " + (oppose ? "bg-amber-700" : "bg-primary")}
                  style={{ width: row.amount / rows[0].amount * 100 + "%" }} />
              </span>
              <strong className="text-right text-[13px] sm:w-32 sm:text-sm">{money(row.amount)}</strong>
              <ChevronDown aria-hidden size={15} className="shrink-0 text-muted-foreground group-open/person:rotate-180" />
            </summary>
            <div className="mb-3 divide-y rounded-md bg-[#f7f9fd] px-3 sm:ml-9 sm:px-5">
              {row.entries.map((entry, i) => <Entry key={i} entry={entry} paths={paths} />)}
              <Link className="home-link inline-flex min-h-11 items-center" href={"/people/" + row.slug + "#company-ties"}>
                Compare {row.name}’s company ties →
              </Link>
            </div>
          </details>
        </li>
      ))}
    </ol>
    {rows.length > 5 && <button type="button" className="home-link min-h-11 cursor-pointer" aria-expanded={expanded}
      onClick={() => setExpanded(!expanded)}>{expanded ? "Show only five" : "Show " + (rows.length - 5) + " more tied at " + money(rows[4].amount)}</button>}
  </>;
}

export function FinancialExplorer({ data }: { data: FinancialNetwork }) {
  const [view, setView] = useState<View>(data.direct.count ? "direct" : data.parentPac.count ? "parentPac"
    : data.leadership.count ? "leadership" : data.paths.length ? "outside" : "direct");
  const [side, setSide] = useState<"support" | "oppose">(data.support.count || !data.oppose.count ? "support" : "oppose");
  const outside = view === "outside";
  const result = data[outside ? side : view];
  const opposite = outside && side === "oppose";
  const label = outside ? (opposite ? "Spent opposing" : "Spent supporting") : "Campaign gifts to";
  return (
    <div className="mt-3 min-w-0 text-sm tabular-nums">
      <div role="group" aria-label="Financial network" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 sm:inline-flex">
        {options.map(([key, title]) => <button key={key} type="button" aria-pressed={view === key}
          onClick={() => setView(key)}
          className="min-h-10 cursor-pointer rounded-md px-1.5 text-[13px] font-medium text-muted-foreground hover:text-foreground aria-pressed:bg-background aria-pressed:text-primary aria-pressed:shadow-sm sm:px-4">
          {title}
        </button>)}
      </div>
      <div aria-live="polite" aria-atomic="false">
        <p className="mt-3 max-w-3xl text-[13px] leading-5 text-muted-foreground"><About view={view} data={data} /></p>
        {outside && data.pending.length > 0 && (
          <p className="mt-2 text-xs leading-5 text-muted-foreground">
            We excluded spending by {data.pending.map(id => data.paths.find(p => p.committeeId === id)?.name ?? id).join(" and ")}.
            The itemized records we could verify do not match the committees’ totals.
          </p>
        )}
        {outside && data.unmatched.map(row => (
          <p className="mt-2 max-w-3xl text-xs leading-5 text-muted-foreground" key={row.id}>
            We excluded {money(row.amount)} that <SourceLink href={row.source}>{row.name}</SourceLink> reported
            because we couldn’t verify a match to a House or Senate candidate.
          </p>
        ))}
        {outside && data.paths.length > 0 && <details className="group/paths max-w-3xl">
          <summary className={summary + " text-[13px] font-medium text-primary"}>
            Funding sources and transfers ({data.paths.length})
            <ChevronDown aria-hidden size={14} className="group-open/paths:rotate-180" />
          </summary>
          <div className="mb-3 rounded-md bg-muted/60 px-4 py-3">
            <p className="text-xs leading-5 text-muted-foreground">Each receipt documents one connection. Donors may have given more or received refunds. Transfers show a separate relationship between committees.</p>
            <ul className="mt-2 grid gap-3 sm:grid-cols-2">
              {data.paths.map(path => <li key={path.source + path.committeeId}><FundingPath path={path} /></li>)}
            </ul>
            {data.paths.some(p => p.committeeId === "C00879510") && <p className="mt-3 text-xs leading-5 text-muted-foreground">
              <SourceLink href="https://www.fec.gov/data/committee/C00879510/?cycle=2026&tab=filings">America PAC’s later filings</SourceLink> also report refunds to Musk.
            </p>}
          </div>
        </details>}
        {outside && !!data.paths.length && <div role="group" aria-label="Spending direction" className="flex gap-5 border-b">
          {(["support", "oppose"] as const).map(key => <button type="button" key={key} aria-pressed={key === side}
            onClick={() => setSide(key)} className={"min-h-11 cursor-pointer border-b-2 border-transparent font-semibold text-muted-foreground aria-pressed:border-current " +
              (key === "oppose" ? "aria-pressed:text-amber-800" : "aria-pressed:text-primary")}>
            {key === "support" ? "Supporting" : "Opposing"} · {data[key].count}
          </button>)}
        </div>}
        {result.count > 0 ? <>
          <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2 pb-2 text-xs text-muted-foreground">
            <span>{result.count > 5 && "Top 5 of "}{result.count} sitting {result.count === 1 ? "member" : "members"}</span>
            <span>{label} {result.count > 5 && "all "}{result.count} · <strong className="text-foreground">{money(result.amount)}</strong></span>
          </div>
          <RankedList key={outside ? side : view} rows={result.rows} paths={data.paths} oppose={opposite} />
        </> : (outside || view === "leadership" || (view === "direct" && data.pac)) &&
          <p className="mt-2 text-[13px]">{outside && !data.paths.length ? "No verified committee funding link in our records."
            : "No matching records for sitting members in this view."}</p>}
      </div>
      <p className="my-3 text-xs leading-5 text-muted-foreground">
        {outside ? "Outside committees spend independently of the campaign. Several companies may share a committee." : "Campaign gifts don’t establish personal payments or political influence."}
        {" "}FEC file dated {outside ? data.asOf : view === "leadership" ? data.giftsDate : data.checksDate}. <Link className="text-primary hover:underline" href="/method#financial-network">How we match records →</Link>
      </p>
    </div>
  );
}

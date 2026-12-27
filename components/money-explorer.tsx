"use client";

import Link from "next/link";
import { useState } from "react";
import { Chart, Dashboard, DirectoryTools, Portrait, Ranking } from "@/components/dashboard";
import { PartyMark } from "@/components/party-mark";
import { SourceLink } from "@/components/ui-bits";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { candidateKey, spendingSummary, type SpendingRow } from "@/lib/dashboard";
import { formatRankedMoney } from "@/lib/format";

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const sides = { support: "For", oppose: "Against" };
const selectStyle = "h-11 w-full min-w-0 truncate rounded-md border border-input bg-background px-2 text-sm";
const pageSize = 30;
type Side = SpendingRow["side"] | "all";

export function MoneyExplorer({ rows, cycleQuery = "" }: { rows: SpendingRow[]; cycleQuery?: string }) {
  const [query, setQuery] = useState("");
  const [committee, setCommittee] = useState("all");
  const [candidate, setCandidate] = useState("all");
  const [side, setSide] = useState<Side>("all");
  const [limit, setLimit] = useState(pageSize);
  const committees = new Map(rows.map((r) => [r.committee, r.committeeName]));
  const names = new Map(rows.map((r) => [candidateKey(r), r.name]));
  const matching = rows.filter((r) => (side === "all" || side === r.side)
    && (committee === "all" || committee === r.committee)
    && (candidate === "all" || candidate === candidateKey(r)));
  const { support, oppose, total, candidates } = spendingSummary(matching);
  const needle = query.trim().toLowerCase();
  const visible = matching.filter((r) => !needle || `${r.name} ${r.seat} ${r.committeeName}`.toLowerCase().includes(needle));
  const active = candidate !== "all" || committee !== "all" || side !== "all";
  const split = (["support", "oppose"] as const).map((id) => {
    const value = id === "support" ? support : oppose;
    return {
      id, value, name: sides[id], detail: currency.format(value),
      share: total ? value / total * 100 : 0,
    };
  });
  const dominant = support >= oppose ? split[0] : split[1];

  function chooseSide(value: Side) {
    setSide(value === side ? "all" : value);
    setLimit(pageSize);
  }

  function reset() {
    setSide("all");
    setCandidate("all");
    setCommittee("all");
    setLimit(pageSize);
  }

  return (
    <section aria-label="Independent spending" className="min-w-0 space-y-4">
      <DirectoryTools label="Filter independent spending"
        count={[side, committee, candidate].filter(v => v !== "all").length}
        search={
        <Input type="search" value={query} placeholder="Find a candidate or PAC" aria-label="Search spending"
          onChange={(event) => { setQuery(event.target.value); setLimit(pageSize); }} className="h-11" />
        }>
        <select className={selectStyle} aria-label="Committee" value={committee}
          onChange={(event) => { setCommittee(event.target.value); setLimit(pageSize); }}>
          <option value="all">All committees</option>
          {[...committees].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <select className={selectStyle} aria-label="Candidate" value={candidate}
          onChange={(event) => { setCandidate(event.target.value); setLimit(pageSize); }}>
          <option value="all">All candidates</option>
          {[...names].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <select className={selectStyle + " col-span-2 lg:col-span-1"} aria-label="Spending side" value={side}
          onChange={(event) => chooseSide(event.target.value as Side)}>
          <option value="all">Both sides</option>
          <option value="support">For</option>
          <option value="oppose">Against</option>
        </select>
      </DirectoryTools>
      <Dashboard chartLabel="Spending by side and candidate" context={<>
        <span>{[committees.get(committee) ?? "All tracked super PACs",
          side === "all" ? "Both sides" : sides[side], names.get(candidate) ?? "All candidates"].join(" · ")}</span>
        {active && <button type="button" onClick={reset}>Reset filters</button>}
      </>} metrics={[
        { label: "Itemized spending", value: formatRankedMoney(total), detail: currency.format(total) },
        { label: "For candidates", value: formatRankedMoney(support), detail: currency.format(support) },
        { label: "Against candidates", value: formatRankedMoney(oppose), detail: currency.format(oppose) },
      ]}>
        <Chart title="Spending breakdown" unit="Itemized" figures={total ? split : []}>
          <div className="dash-spending dash-plot">
            <div className="dash-ring" aria-hidden>
              <svg viewBox="0 0 120 120">
                {split.map(({ id, name, share, detail }) => share > 0 && (
                  <circle key={id} cx="60" cy="60" r="50" fill="none" stroke={`var(--${id})`}
                    strokeWidth="15" pathLength={100} transform="rotate(-90 60 60)"
                    strokeDasharray={`${share} 100`} strokeDashoffset={id === "support" ? 0 : -split[0].share}
                    onClick={() => chooseSide(id)}>
                    <title>{`${name} · ${detail}`}</title>
                  </circle>
                ))}
              </svg>
              <div><strong>{Number(dominant.share.toFixed(1))}%</strong>{dominant.name}</div>
            </div>
            <div>
              {split.map(({ id, name, share, detail }) => (
                <button key={id} type="button" onClick={() => chooseSide(id)}
                  aria-pressed={side === id} data-tip={detail}>
                  <span style={{ background: `var(--${id})` }} />{name} <strong>{share.toFixed(1)}%</strong><span className="sr-only"> · {detail}</span>
                </button>
              ))}
            </div>
          </div>
        </Chart>
        <Ranking title="Spending by candidate" unit="For + against" rows={candidates.slice(0, 5).map((entry) => {
          const { row } = entry;
          const key = candidateKey(row);
          return {
            key, name: row.name, value: entry.total, display: formatRankedMoney(entry.total),
            detail: `${row.seat} · ${currency.format(entry.total)} (${currency.format(entry.support)} for, ${currency.format(entry.oppose)} against)`,
            supportShare: entry.total ? entry.support * 100 / entry.total : 0,
            mark: <><Portrait id={row.member?.id} name={row.name} /><PartyMark party={row.party} /></>,
            selected: key === candidate,
            onClick: () => { setCandidate(candidate === key ? "all" : key); setLimit(pageSize); },
          };
        })} />
      </Dashboard>
      <p role="status" className="text-xs text-muted-foreground">
        {visible.length ? `Showing ${Math.min(visible.length, limit)} of ${visible.length} candidate, committee and side combinations.` : "No spending matches these filters and search."}
        {" "}Each amount links to FEC filings. Superseded filings are excluded.
      </p>
      {visible.length > 0 && <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Candidate</TableHead>
            <TableHead className="hidden sm:table-cell">Committee</TableHead>
            <TableHead>Side</TableHead>
            <TableHead className="text-right">Amount</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.slice(0, limit).map((item) => (
            <TableRow key={`${item.committee}-${candidateKey(item)}-${item.side}`}>
              <TableCell className="wrap-anywhere whitespace-normal max-sm:px-1 max-sm:text-[13px]">
                <span className="inline-flex items-center gap-2">
                  <PartyMark party={item.party} />
                  {item.member ? <Link href={`/people/${item.member.slug}`} className="font-medium hover:underline">{item.name}</Link>
                    : <span className="font-medium">{item.name}</span>}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {item.seat}{item.party && " · " + item.party.slice(0, 3)}
                  <Link href={`/money/${item.committee}${cycleQuery}`} className="hover:underline sm:hidden"> · {item.committeeName}</Link>
                </span>
              </TableCell>
              <TableCell className="hidden sm:table-cell">
                <Link href={`/money/${item.committee}${cycleQuery}`} className="hover:underline">{item.committeeName}</Link>
              </TableCell>
              <TableCell className="text-xs">{sides[item.side]}</TableCell>
              <TableCell className="text-right max-sm:px-1 max-sm:text-xs">
                <SourceLink href={item.sourceUrl}><span title={currency.format(item.amount)}>{formatRankedMoney(item.amount)}</span></SourceLink>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>}
      {visible.length > limit && <button type="button" onClick={() => setLimit(limit + pageSize)}
        className="min-h-10 text-sm font-medium text-primary hover:underline">Show {Math.min(visible.length - limit, pageSize)} more</button>}
    </section>
  );
}

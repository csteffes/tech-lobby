"use client";

import { useState } from "react";
import Link from "next/link";
import { Dashboard, Ranking } from "@/components/dashboard";
import { matchesBillActivity } from "@/lib/dashboard";
import { Input } from "@/components/ui/input";
import { PartyMark } from "@/components/party-mark";
import { billSearchKey } from "@/lib/bill-search";
import { StagePill } from "@/components/ui-bits";

export type BillRow = {
  slug: string;
  label: string;
  title: string;
  stage: string;
  resolution: boolean;
  sponsor: string;
  sponsorParty: string | null;
  latestDate: string;
  latestText: string;
  clientCount: number;
  carriedInto: string[];
};

const FILTERS = [
  { id: "default", label: "Named in filings or advanced" },
  { id: "all", label: "All activity" },
  { id: "moved", label: "Moved past introduction" },
  { id: "passed", label: "Passed a chamber" },
  { id: "lobbied", label: "Named in lobbying filings" },
  { id: "carried", label: "Text carried into another bill" },
] as const;

const selectStyle = "h-11 min-w-0 rounded-md border border-input bg-background px-2 text-sm";

export function BillExplorer({ rows, stages }: { rows: BillRow[]; stages: { id: string; label: string }[] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [kind, setKind] = useState("bills");
  const [stage, setStage] = useState("all");
  const [limit, setLimit] = useState(40);
  const measures = rows.filter((row) => (kind === "all" || row.resolution === (kind === "resolutions"))
    && matchesBillActivity(row, filter));
  const matching = measures.filter((row) => stage === "all" || row.stage === stage);
  const noun = kind === "all" ? "Measures" : kind === "resolutions" ? "Resolutions" : "Bills";
  const keyword = query.trim().toLowerCase();
  const key = billSearchKey(query);
  const visible = matching.filter((row) => !keyword || row.slug.startsWith(key)
    || `${row.label} ${row.title} ${row.sponsor}`.toLowerCase().includes(keyword));
  const leaders = matching.filter((r) => r.clientCount > 0)
    .sort((a, b) => b.clientCount - a.clientCount).slice(0, 5);
  function changeStage(value: string) {
    setStage(value);
    setLimit(40);
  }

  return (
    <div className="min-w-0 space-y-4">
      <Dashboard context={<>
        <span>{noun} · {FILTERS.find((f) => f.id === filter)?.label} · {stages.find((s) => s.id === stage)?.label ?? "All stages"}</span>
        {(filter !== "all" || stage !== "all" || kind !== "bills") &&
          <button type="button" onClick={() => { setKind("bills"); setFilter("all"); changeStage("all"); }}>Reset filters</button>}
        <a className="text-primary hover:underline" href="#carried">Text in larger bills ↓</a>
      </>} metrics={[
        { label: noun + " introduced", value: matching.length },
        { label: "Advanced", value: matching.filter((r) => r.stage !== "introduced").length },
        kind === "resolutions"
          ? { label: "Passed a chamber", value: matching.filter((r) => matchesBillActivity(r, "passed")).length }
          : { label: "Became law", value: matching.filter((r) => r.stage === "law").length },
      ]}>
        <Ranking title="Legislative progress" unit="Current stage" max={matching.length}
          rows={stages.flatMap(({ id, label }) => {
            const count = matching.filter((r) => r.stage === id).length;
            return count ? [{
              key: id, name: id === "introduced" ? "Introduced only" : label, value: count,
              detail: `${count} of ${matching.length} · ${(100 * count / matching.length).toFixed(1)}%`,
              selected: stage === id, onClick: () => changeStage(stage === id ? "all" : id),
            }] : [];
          })} />
        <Ranking title="Most lobbied" unit="Distinct clients" empty="No matching lobbying filings."
          rows={leaders.map((r) => ({
            key: r.slug, name: r.label, subtitle: r.title, value: r.clientCount, href: `/bills/${r.slug}`,
            detail: `${r.clientCount} clients · ${r.title}`,
          }))} />
      </Dashboard>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-[2fr_1fr_1.5fr_1.2fr]">
        <Input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setLimit(40); }}
          placeholder="Bill number, title or sponsor" aria-label="Search bills" className="col-span-full h-11 lg:col-span-1" />
        <select aria-label="Measure type" className={selectStyle} value={kind}
          onChange={(event) => { setKind(event.target.value); changeStage("all"); }}>
          <option value="bills">Bills</option>
          <option value="resolutions">Resolutions</option>
          <option value="all">Bills &amp; resolutions</option>
        </select>
        <select aria-label="Bill status or activity" className={selectStyle} value={filter}
          onChange={(event) => { setFilter(event.target.value); setLimit(40); }}>
          {FILTERS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
        <select aria-label="Current stage" className={selectStyle + " col-span-2 lg:col-span-1"} value={stage}
          onChange={(event) => changeStage(event.target.value)}>
          <option value="all">All stages</option>
          {stages.map(({ id, label }) => <option key={id} value={id}>{id === "introduced" ? "Introduced only" : label}</option>)}
        </select>
      </div>

      <p className="text-xs text-muted-foreground">
        {visible.length.toLocaleString()} {visible.length === 1 ? noun.toLowerCase().slice(0, -1) : noun.toLowerCase()}, newest action first
      </p>

      {visible.length === 0 ? (
        <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          No matches. Try changing the filters or search.
        </p>
      ) : (
        <ul className="divide-y border-t">
          {visible.slice(0, limit).map((row) => (
            <li key={row.slug} className="py-4">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <Link href={`/bills/${row.slug}`} className="font-semibold text-primary underline-offset-2 hover:underline">
                  {row.label}
                </Link>
                <span className="text-sm text-foreground">{row.title}</span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <StagePill stage={row.stage} />
                {row.sponsor ? (
                  <span className="inline-flex items-center gap-1.5">
                    {row.sponsorParty ? <PartyMark party={row.sponsorParty} /> : null}
                    {row.sponsor}
                  </span>
                ) : null}
                <span>· {row.latestDate}</span>
                {row.clientCount > 0 ? (
                  <span>
                    · {row.clientCount} {row.clientCount === 1 ? "client" : "clients"} in filings
                  </span>
                ) : null}
                {row.carriedInto.length > 0 ? <span>· text found in {row.carriedInto.join(", ")}</span> : null}
              </div>
              <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">{row.latestText}</p>
            </li>
          ))}
        </ul>
      )}
      {visible.length > limit ? (
        <button
          type="button"
          onClick={() => setLimit((value) => value + 60)}
          className="w-full rounded-lg bg-muted px-4 py-2 text-xs font-medium text-foreground hover:bg-muted/80"
        >
          Show more ({visible.length - limit} remaining)
        </button>
      ) : null}
    </div>
  );
}

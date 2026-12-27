"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ChevronDown, Search } from "lucide-react";
import { PartyMark } from "@/components/party-mark";
import { BillTieMarks, BillTiePanel } from "@/components/bill-ties";
import type { TiePreview } from "@/lib/bill-ties";
import { visibleTies } from "@/lib/bill-tie-preview";
import { compareCompanyPriority } from "@/lib/company-priority";
import { billMatchesQuery, billSearchKey, billSearchText } from "@/lib/bill-search";
import type { Bill } from "@/lib/congress";
import { withQuery } from "@/lib/query";

export type BillRow = Pick<Bill, "congress" | "slug" | "label" | "title" | "officialTitle" | "aliases" | "stage"> & {
  kind: "provisions" | "bills" | "larger" | "resolutions";
  sponsor: string;
  sponsorParty: string | null;
  latestDate: string;
  dateLabel: string;
  latestText: string;
  pending: boolean;
  clients: string[];
  ties: TiePreview;
  introduced: string;
  shared: { larger: boolean; slug: string; label: string; version: string; date: string; absent: boolean }[];
};

const modes = [
  ["all", "All bills"], ["named", "Named in filings"], ["shared", "Shared wording"],
];
const grid = "grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 md:grid-cols-[minmax(0,1fr)_16%_14%_10.5rem_4.5rem] lg:grid-cols-[minmax(0,1fr)_16%_14%_12rem_5.5rem]";
const select = "h-11 min-w-0 rounded-md border border-input bg-background px-2 text-sm";
const pageSize = 30;
const defaults = { q: "", stage: "", sort: "clients", view: "all", kind: "bills", overlap: "", congress: "" };

type Props = {
  rows: BillRow[];
  cycle: number;
  stages: { id: string; label: string }[];
  names: Record<string, string>;
};

export function BillExplorer({ rows, stages, names, cycle }: Props) {
  const params = useSearchParams();
  const [limit, setLimit] = useState(pageSize);
  const [q, setQuery] = useState(params.get("q") ?? "");
  const [overlap, setOverlap] = useState(params.get("overlap") === "1" ? "1" : "");
  useEffect(() => {
    const restore = () => {
      const query = new URLSearchParams(window.location.search);
      setQuery(query.get("q") ?? "");
      setOverlap(query.get("overlap") === "1" ? "1" : "");
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  const stage = stages.find((item) => item.id === params.get("stage"))?.id ?? "";
  const sort = params.get("sort") === "date" ? "date" : "clients";
  const view = params.get("view") === "related" ? "related" : modes.find(([key]) => key === params.get("view"))?.[0] ?? "all";
  const comparing = view === "shared" || view === "related";
  const kind = ["larger", "resolutions", "provisions"].find((key) => key === params.get("kind")) ?? "bills";
  const congresses = [...new Set(rows.map(row => String(row.congress)))].sort();
  const congress = congresses.find(term => term === params.get("congress")) ?? "";
  const filters = { q, stage, sort, view, kind, overlap, congress };

  function urlFor(next: typeof filters) {
    const changed = Object.entries(next).filter(([key, value]) => value !== defaults[key as keyof typeof defaults]);
    return withQuery("/bills", Object.fromEntries(changed));
  }
  function update(change: Partial<typeof filters>) {
    const path = urlFor({ ...filters, ...change });
    if (change.q !== undefined) setQuery(change.q);
    if (change.overlap !== undefined) setOverlap(change.overlap);
    if (Object.keys(change).length === 1 && change.q !== undefined) window.history.replaceState(null, "", path);
    else window.history.pushState(null, "", path);
    setLimit(pageSize);
  }

  const selected = rows.filter(r => !congress || String(r.congress) === congress);
  const all = selected.filter((r) => r.kind === "bills");
  const laws = all.filter((r) => r.stage === "law");
  const advanced = all.filter((r) => r.stage !== "introduced");
  const citation = billSearchKey(q);
  const cited = selected.filter(r => r.slug === citation || r.slug.split("-").at(-1) === citation);
  const exact = cited[0];
  const term = billSearchText(q);
  const focusFirm = term && Object.keys(names).find(id => billSearchText(names[id]) === term || billSearchText(id) === term ||
    (term === "a16z" && id === "a16z-andreessen-horowitz"));
  const matches = selected.filter((r) => {
    if (exact ? !cited.includes(r) : r.kind !== kind) return false;
    if (stage && stage !== r.stage) return false;
    if (overlap && !r.ties.overlaps) return false;
    if (view === "named" && !r.clients.length) return false;
    if (comparing && !r.shared.some((match) => match.larger === (view === "shared"))) return false;
    if (exact || billMatchesQuery(r, q) || (term && billSearchText(r.sponsor).includes(term))) return true;
    if (!term) return false;
    const firms = overlap ? r.ties.slugs.slice(0, r.ties.overlaps) : [...r.clients, ...r.ties.slugs];
    return firms.some(id => (view !== "named" || r.clients.includes(id)) &&
      (id === focusFirm || billSearchText(names[id] ?? id).includes(term)));
  }).sort((a, b) => (sort === "clients" ? b.clients.length - a.clients.length : 0) ||
    b.latestDate.localeCompare(a.latestDate) || a.slug.localeCompare(b.slug));

  const scope = exact?.kind ?? kind;
  const unit = scope === "resolutions" ? "resolution" : scope === "larger" ? "larger bill" : "bill";
  const current = urlFor(filters);
  const returned = current === "/bills" ? undefined : current;
  const named = matches.filter(r => focusFirm ? r.clients.includes(focusFirm) : r.clients.length > 0).length;
  const stageNames = Object.fromEntries(stages.map(({ id, label }) => [id, label]));

  return (
    <section className="min-w-0 space-y-2 sm:space-y-3" aria-label="Bills directory">
      <p className="text-sm leading-5 sm:text-[15px] sm:leading-6 text-muted-foreground">
        Of {all.length} standalone AI-related bills tracked, {advanced.length} advanced past introduction.{" "}
        {laws.length === 1 ? <>Only the <button type="button" className="font-semibold text-primary hover:underline"
          onClick={() => update({ ...defaults, stage: "law", congress })}>{laws[0].title}</button> became law.</> :
          <>{laws.length} became law.</>}
      </p>
      <div className="grid grid-cols-[1.2fr_1fr] gap-2 pt-1 md:grid-cols-[minmax(0,1fr)_12rem_10rem]">
        <label className="col-span-full flex h-11 min-w-0 items-center gap-2 rounded-md border border-input px-3 focus-within:ring-2 focus-within:ring-ring md:col-span-1">
          <Search size={18} aria-hidden className="shrink-0 text-muted-foreground" />
          <input type="search" value={q}
            aria-label="Search by bill, sponsor, client or firm" placeholder="Bill, sponsor, client or firm"
            onChange={(e) => update({ q: e.target.value })}
            className="h-full min-w-0 flex-1 text-base outline-none md:text-sm" />
        </label>
        <select className={select} value={stage} aria-label="Legislative stage"
          onChange={(e) => update({ stage: e.target.value })}>
          <option value="">All stages</option>
          {stages.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
        <select className={select} value={sort} aria-label="Sort bills" onChange={(e) => update({ sort: e.target.value })}>
          <option value="clients">Most clients</option>
          <option value="date">Latest action</option>
        </select>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 border-b">
        <div className="flex w-full items-stretch justify-between gap-1.5 text-xs min-[390px]:text-[13px] sm:w-auto sm:gap-6 sm:text-sm">
          {modes.map(([id, label]) => (
            <button type="button" key={id} aria-pressed={id === "shared" ? comparing : view === id}
              onClick={() => update({ view: id, kind: id === "named" ? scope : "bills" })}
              className="-mb-px min-h-11 border-b-2 border-transparent font-medium text-muted-foreground aria-pressed:border-primary aria-pressed:font-bold aria-pressed:text-primary">
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-1 text-xs text-muted-foreground sm:text-[13px]">
        <p role="status" aria-live="polite">
          {matches.length} {unit}{matches.length === 1 ? "" : "s"}
          {view === "shared" ? " with shared wording in larger bills" :
            view === "related" ? " sharing wording with another standalone bill" : view === "named" ? " named in filings" :
            focusFirm ? <> · {named} in this firm’s filings</> :
            <> · {named} named<span className="hidden min-[380px]:inline"> in filings</span></>}
        </p>
        {congresses.length > 1 && (
          <select className="min-h-8 bg-background text-xs" aria-label="Congress" value={congress}
            onChange={event => update({ congress: event.target.value })}>
            <option value="">All Congresses</option>
            {congresses.map(term => <option key={term} value={term}>{term}th Congress</option>)}
          </select>
        )}
        {comparing ? (
          <select className="min-h-8 bg-background text-xs text-muted-foreground" aria-label="Compare wording with"
            value={view} onChange={(e) => update({ view: e.target.value })}>
            <option value="shared">In larger bills</option>
            <option value="related">In other standalone bills</option>
          </select>
        ) : (
          <select className="min-h-8 bg-background text-xs text-muted-foreground" aria-label="Measure type"
            value={scope} onChange={(e) => update({ kind: e.target.value, view: "all", q: exact ? "" : q })}>
            <option value="bills">Standalone bills</option>
            <option value="resolutions">Resolutions</option>
            <option value="larger">Larger bills</option>
            <option value="provisions">Reviewed AI provisions</option>
          </select>
        )}
        {returned && <button type="button" onClick={() => update(defaults)} className="min-h-8 shrink-0 font-medium text-primary hover:underline">Clear all</button>}
      </div>
      <div className="flex flex-wrap items-start justify-between gap-x-2 text-xs leading-5 text-muted-foreground">
        <div className="min-w-0 flex-1 basis-36">
          <p className="hidden pt-1 sm:block">
            Select a logo for sources. A connection alone doesn’t establish support, bill funding or influence.
          </p>
          <details className="max-w-2xl">
            <summary className="w-fit py-1 font-medium hover:text-foreground">How we rank ties</summary>
            <p className="pb-1">
              We show up to four logos for firms whose lobbying reports name the bill or whose public endorsements we verified.
              When we find only indirect ties, we label them separately. Within each group, we list NVIDIA, OpenAI and Anthropic first
              as an editorial choice. Logo order doesn’t measure influence.
              An exact company search highlights that firm. Select a logo for sources or the + count for all matches.
            </p>
            <p className="py-1">
              “Bill + financial ties” requires both bill activity and a lawmaker’s financial disclosure or campaign contributions from an affiliated PAC, executive or employees.
              For other firms, we prioritize financial ties to the sponsor or a documented co-lead. We then rank by financial disclosures,
              number of evidence types, endorsements, quarters reported and the largest single PAC or executive total. Remaining ties sort alphabetically.
            </p>
            <p className="py-1">
              Clients count once per bill. We match {cycle - 1}–{String(cycle).slice(-2)} campaigns by FEC candidate ID. Employee, household, nonprofit, position and co-lead coverage is selective.
              We don’t attribute outside spending or a nonprofit’s position to its donors. Missing records don’t rule out a connection.
            </p>
          </details>
        </div>
        <label className="flex min-h-8 cursor-pointer items-center gap-2 font-medium text-foreground">
          <input type="checkbox" checked={Boolean(overlap)} onChange={e => update({ overlap: e.target.checked ? "1" : "" })}
            className="size-3.5 accent-primary" />
          Bill + financial ties
        </label>
      </div>
      <p className="text-xs leading-5 text-muted-foreground sm:hidden">
        Tap a logo for sources. Ties alone don’t prove support, bill funding or influence.
      </p>
      {comparing && <p className="text-xs text-muted-foreground">Wording can appear in either order and may change before enactment.</p>}
      <div>
        <div className={grid + " max-md:hidden rounded-md bg-muted px-3 py-2 text-xs font-medium text-muted-foreground"} aria-hidden>
          <span>Bill &amp; sponsor</span><span>Current stage</span><span>Last action</span><span>Tech ties</span><span className="text-right">Clients</span>
        </div>
        <ul className="divide-y border-y md:border-t-0">
          {matches.slice(0, limit).map((row) => (
            <BillItem key={row.slug + ":" + overlap + ":" + focusFirm} row={row}
              ties={visibleTies(row.ties, Boolean(overlap), focusFirm)}
              larger={view !== "related"} names={names} stage={stageNames[row.stage]} returned={returned} term={term} />
          ))}
        </ul>
        {matches.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No matches. Try another search or clear the filters.</p>}
      </div>
      {matches.some((row) => !row.pending && !row.clients.length) && (
        <p className="text-xs text-muted-foreground">“No match” means no qualifying reference in the filings we track. “Awaiting filings” means introduction after the latest covered quarter.</p>
      )}
      {matches.length > limit && <button type="button" className="min-h-11 text-sm font-medium text-primary hover:underline"
        onClick={() => setLimit(limit + pageSize)}>Show {Math.min(pageSize, matches.length - limit)} more</button>}
    </section>
  );
}

function BillItem({ row, ties, larger, names, stage, returned, term }: {
  ties: ReturnType<typeof visibleTies>;
  row: BillRow; larger: boolean; names: Props["names"]; stage: string; returned?: string; term: string;
}) {
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState<string | null>(null);
  const href = withQuery("/bills/" + row.slug, { from: returned });
  const count = row.clients.length;
  const clients = open ? [...row.clients].sort((a, b) => {
    const hit = (id: string) => Number(billSearchText(names[id] ?? id).includes(term));
    return hit(b) - hit(a) || compareCompanyPriority(a, b) || (names[a] ?? a).localeCompare(names[b] ?? b);
  }) : [];
  return (
    <li className="py-3 md:px-3 md:py-3.5">
      <div className={grid}>
        <div className="min-w-0 wrap-anywhere">
          <Link href={href} className="font-semibold leading-snug tracking-tight underline-offset-2 hover:underline">
            <span className="block">{row.title}</span>
            <span className="mr-2 text-[13px] font-medium tracking-normal text-primary">{row.label} · {row.congress}th</span>
          </Link>
          {row.sponsor && <span className="mt-0.5 inline-flex max-w-full items-center gap-1.5 text-[13px] leading-5 text-muted-foreground">
            {row.sponsorParty && <PartyMark party={row.sponsorParty} />}{row.sponsor}
          </span>}
        </div>
        <span className="col-start-1 row-start-2 flex items-center gap-1.5 text-[13px] md:col-start-auto md:row-start-auto">
          <span aria-hidden className={"size-1.5 shrink-0 rounded-full " + (row.stage === "law" ? "bg-positive" : row.stage === "introduced" ? "bg-muted-foreground" : "bg-primary")} />
          {stage}
        </span>
        <time className="col-start-2 row-start-2 text-right text-xs text-muted-foreground md:col-start-auto md:row-start-auto md:text-left md:text-[13px]" dateTime={row.latestDate}>
          <span className="sr-only">Last action </span>{row.dateLabel}
        </time>
        <BillTieMarks bill={row} ties={ties} names={names} selection={selection}
          choose={slug => { setSelection(slug); setOpen(false); }} />
        {count ? <button type="button" className="col-start-2 row-start-1 flex min-h-11 items-center justify-end gap-1 self-start font-semibold text-primary hover:underline md:col-start-auto md:row-start-auto md:self-center"
          aria-expanded={open} aria-controls={"clients-" + row.slug}
          onClick={() => { setOpen(!open); setSelection(null); }}>
          {count} <span className="text-xs font-medium md:sr-only">{count === 1 ? "client" : "clients"}</span>
          <span className="sr-only"> for {row.label}</span>
          <ChevronDown size={15} className={open ? "rotate-180" : ""} aria-hidden />
        </button> : <span className="col-start-2 row-start-1 max-w-24 justify-self-end text-right text-xs text-muted-foreground md:col-start-auto md:row-start-auto">
          {row.pending ? "Awaiting filings" : "No match"}
        </span>}
      </div>
      <div id={"ties-" + row.slug} hidden={!selection}>
        {selection && <BillTiePanel bill={row} ties={ties} names={names} selection={selection} choose={setSelection} />}
      </div>
      {row.shared.filter((match) => match.larger === larger).map((match) => (
        <Link className="mt-1.5 block text-xs font-medium leading-5 text-primary hover:underline" key={match.slug}
          href={href + "#shared-" + match.slug}>
          Shared wording with {match.label} · {match.version} · {match.date}{match.absent && " · Absent from enrolled text"} →
        </Link>
      ))}
      {count > 0 && <div id={"clients-" + row.slug} hidden={!open} className="mt-3 rounded-md bg-muted px-3 py-3 text-sm leading-6">
        {clients.slice(0, 8).map((slug, index) => (
          <span key={slug}>{index > 0 && ", "}<Link href={`/companies/${slug}?tab=bills&window=all&chamber=any`} className="hover:underline">{names[slug] ?? slug}</Link></span>
        ))}
        {count > 8 && ` and ${count - 8} more`}
        <Link href={href + "#lobbying"} className="mt-1 block font-medium text-primary hover:underline">View all lobbying disclosures →</Link>
        <p className="mt-1 text-xs text-muted-foreground">Last action · {row.latestText}</p>
      </div>}
    </li>
  );
}

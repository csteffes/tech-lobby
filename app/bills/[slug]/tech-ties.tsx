"use client";

import { ChevronDown, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BillTieMark, BillTieRecord, connectionLabel, tieSummary } from "@/components/bill-ties";
import type { TechTie, TiePreview } from "@/lib/bill-ties";

type Firm = TechTie & { name: string; href?: string };
type Props = Pick<TiePreview, "direct" | "nonprofit"> & { firms: Firm[]; pending: boolean; showLobbying?: boolean };
type Kind = TechTie["records"][number]["kind"];

const categories: { label: string; kinds: Kind[] }[] = [
  { label: "Lobbying", kinds: ["Lobbying"] },
  { label: "Public positions", kinds: ["Endorsement", "Related position"] },
  { label: "Nonprofit ties", kinds: ["Nonprofit"] },
  { label: "Campaign contributions", kinds: ["PAC", "Executive", "Employees"] },
];

function FirmRow({ firm, open, toggle }: { firm: Firm; open: boolean; toggle: () => void }) {
  const { name, slug, records, href } = firm;
  const { kinds, count } = tieSummary(records);
  const id = "tech-tie-" + slug;
  return (
    <li>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={toggle}
        className="group grid min-h-14 w-full grid-cols-[auto_1fr_auto_auto] items-center gap-x-2 gap-y-0.5 py-2 text-left hover:text-primary aria-expanded:text-primary sm:px-3 md:grid-cols-[auto_30%_1fr_auto_auto] md:gap-x-4">
        <BillTieMark slug={slug} name={name} />
        <span className="font-semibold">{name}</span>
        <span className="col-span-3 col-start-2 row-start-2 text-xs leading-5 text-muted-foreground md:col-auto md:row-auto md:text-[13px]">
          {kinds}
        </span>
        <span className="text-xs font-medium whitespace-nowrap text-primary sm:text-[13px]" title="Distinct source links">
          {count} {count === 1 ? "source" : "sources"}
        </span>
        <ChevronDown aria-hidden className="size-4 text-primary transition-transform group-aria-expanded:rotate-180 motion-reduce:transition-none" />
      </button>
      <div id={id} hidden={!open} className="mb-3 divide-y rounded-md bg-muted/60 px-3 sm:px-5">
        {open && records.map((record, i) => <BillTieRecord key={i} record={record} showAllSources />)}
        {open && href && <div>
          <Link href={href} className="home-link inline-flex min-h-11 items-center">View {name} profile →</Link>
        </div>}
      </div>
    </li>
  );
}

export function BillTechTies({ firms, direct, nonprofit, pending, showLobbying }: Props) {
  const [query, setQuery] = useState("");
  const available = categories.filter(({ kinds }) => firms.some(firm => firm.records.some(r => kinds.includes(r.kind))));
  const [category, setCategory] = useState(() =>
    showLobbying && available.length > 1 ? available.find(c => c.kinds.includes("Lobbying")) ?? null : null);
  const [expanded, setExpanded] = useState(new Set<string>());
  // A direct link can arrive before the streamed bill replaces the loading state.
  useEffect(() => {
    if (window.location.hash === "#tech-ties" && window.scrollY === 0) {
      document.getElementById("tech-ties")?.scrollIntoView();
    }
  }, []);

  const search = query.trim().toLowerCase();
  // Use the directory's ranked groups before filtering so an indirect tie
  // cannot move into the bill activity group when other firms are hidden.
  const groups = [
    { title: "Bill activity", rows: firms.slice(0, direct) },
    { title: "Via a nonprofit", rows: firms.slice(direct, direct + nonprofit) },
    { title: "Lawmaker only", rows: firms.slice(direct + nonprofit) },
  ].map(group => ({
    ...group,
    rows: group.rows.filter(firm =>
      (!category || firm.records.some(r => category.kinds.includes(r.kind))) &&
      (!search || firm.name.toLowerCase().includes(search) ||
        firm.records.some(r => [connectionLabel(r), r.role, r.text].some(value => value?.toLowerCase().includes(search))))),
  }));
  const visible = groups.flatMap(group => group.rows);
  const allOpen = visible.every(firm => expanded.has(firm.slug));
  function toggle(rows: Firm[], open: boolean) {
    const next = new Set(expanded);
    for (const firm of rows) {
      if (open) next.add(firm.slug);
      else next.delete(firm.slug);
    }
    setExpanded(next);
  }

  return (
    <section id="tech-ties" aria-labelledby="tech-ties-title" className="min-w-0 border-t pt-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 id="tech-ties-title" className="home-heading">How are tech companies connected?</h2>
          {firms.length > 0 && <span role="status" className="text-[13px] text-muted-foreground">
            {search || category ? `${visible.length} of ` : ""}{firms.length} {firms.length === 1 ? "firm" : "firms"}
          </span>}
        </div>
        {firms.length > 1 && (
          <div className="flex items-center gap-3 max-sm:has-[input]:w-full sm:gap-5">
            {firms.length >= 8 && (
              <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-md border border-input px-3 focus-within:border-primary sm:w-64">
                <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <input type="search" aria-label="Search firms and connections" placeholder="Firm or connection"
                  value={query} onChange={event => setQuery(event.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-base placeholder:text-muted-foreground focus-visible:outline-none sm:text-sm" />
              </label>
            )}
            {visible.length > 0 && <button type="button" className="home-link min-h-10 shrink-0" onClick={() => toggle(visible, !allOpen)}>
              {allOpen ? "Collapse all" : "Expand all"}
            </button>}
          </div>
        )}
      </div>
      <p className="mt-1.5 leading-5 text-muted-foreground">
        {firms.length
          ? "Select a firm to see the records. A lobbying report can name a bill without revealing the company’s position. A contribution to a sponsor doesn’t establish influence."
          : "We found no documented ties to tech companies or venture firms in the records we reviewed."}
        {pending && " This bill was introduced after the latest reporting quarter."}
      </p>
      {available.length > 1 && <div role="group" aria-label="Filter firms by evidence" className="mt-2 flex flex-wrap gap-x-5">
        {[null, ...available].map(option => (
          <button key={option?.label ?? "all"} type="button" aria-pressed={category === option}
            onClick={() => setCategory(option)}
            className="min-h-11 border-b-2 border-transparent text-[13px] font-medium text-muted-foreground hover:text-primary aria-pressed:border-primary aria-pressed:text-primary">
            {option?.label ?? "All firms"}
          </button>
        ))}
      </div>}
      {search && !visible.length && <p className="mt-4">No matches.{" "}
        <button type="button" className="font-medium text-primary hover:underline" onClick={() => { setCategory(null); setQuery(""); }}>Clear filters</button>
      </p>}
      {groups.map(({ title, rows }) => rows.length > 0 && (
        <div key={title} className="mt-4">
          <h3 className="rounded-md bg-muted px-3 py-2 text-[13px] font-semibold">
            {title} <span className="ml-1 font-normal text-muted-foreground">· {rows.length}</span>
          </h3>
          <ul className="divide-y">
            {rows.map(firm => (
              <FirmRow key={firm.slug} firm={firm} open={expanded.has(firm.slug)}
                toggle={() => toggle([firm], !expanded.has(firm.slug))} />
            ))}
          </ul>
        </div>
      ))}
      {firms.length > 0 && <p className="mt-3 text-xs leading-5 text-muted-foreground">
        {firms.length > 1 && "Each firm appears once. "}Lawmaker ties can predate or follow the bill.
        We cover selected nonprofit grants, personal disclosures and individual contributions.
      </p>}
    </section>
  );
}

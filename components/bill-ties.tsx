"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronLeft, X } from "lucide-react";
import { CompanyLogo, OrganizationMark } from "@/components/company-logo";
import type { TechTie } from "@/lib/bill-ties";
import type { visibleTies } from "@/lib/bill-tie-preview";

type Props = {
  bill: { slug: string; label: string; introduced: string };
  ties: ReturnType<typeof visibleTies>;
  names: Record<string, string>;
  selection: string | null;
  choose: (slug: string | null) => void;
  primaryKind?: TechTie["records"][number]["kind"];
};

// Some firms in the finance and disclosure records have no lobbying profile.
const localMarks = new Set(["8vc", "greylock", "sv-angel", "perplexity", "tiktok",
  "farsight-studios", "accrete-ai-government", "bria-artificial-intelligence",
  "magicschool-ai", "rego-payment-architectures", "x-corp"]);

export function BillTieMark({ slug, name }: { slug: string; name: string }) {
  const size = "size-8 [&_img]:p-0.5";
  if (localMarks.has(slug) || slug === "ampere-computing-employer") {
    const ext = slug === "ampere-computing-employer" ? ".ico" : ".png";
    return <OrganizationMark src={"/logos/bill-" + slug + ext} name={name} className={size} />;
  }
  // The general manifest has unrelated domains for these names.
  if (["armada-systems", "avathon", "cohere", "reflection-ai", "shift5", "wiz"].includes(slug))
    return <OrganizationMark name={name} className={size} />;
  return <CompanyLogo slug={slug} name={name} className={size} />;
}

export function BillTieMarks({ bill, ties, names, selection, choose }: Props) {
  const { slugs, shown, group } = ties;
  const additional = slugs.length - shown.length;
  const inList = Boolean(selection && !shown.includes(selection));
  const context = group === "Lawmakers" ? "Lawmaker only" : group === "Nonprofit" ? "Via nonprofit" : "Tech ties";
  if (!shown.length) return <span className="hidden text-xs text-muted-foreground md:block">
    <span aria-hidden>—</span><span className="sr-only">No documented tech tie in this dataset</span>
  </span>;
  return (
    <div className="col-span-full flex flex-wrap items-center gap-x-2 md:col-span-1 md:flex-col md:items-start">
      <span className={"text-xs text-muted-foreground " + (group === "Bill" ? "md:sr-only" : "")}>{context}</span>
      <div className="flex items-center">
        {shown.map(slug => (
          <button type="button" key={slug} title={names[slug] + " · " + context}
            className="flex h-10 w-8 items-center justify-center rounded-md hover:ring-1 hover:ring-border aria-expanded:ring-2 aria-expanded:ring-primary md:h-9 lg:w-9"
            aria-label={names[slug] + " · " + context + " · " + bill.label}
            aria-expanded={selection === slug} aria-controls={"ties-" + bill.slug}
            onClick={() => choose(selection === slug ? null : slug)}>
            <BillTieMark slug={slug} name={names[slug]} />
          </button>
        ))}
        {additional > 0 && (
          <button type="button" className="h-10 min-w-8 rounded-md px-1 text-xs font-semibold text-primary hover:bg-muted aria-expanded:bg-primary/10"
            aria-expanded={inList} aria-controls={"ties-" + bill.slug}
            aria-label={"+" + additional + " · View all tech ties for " + bill.label}
            onClick={() => choose(selection === "all" ? null : "all")}>+{additional}</button>
        )}
      </div>
    </div>
  );
}

type Evidence = TechTie["records"][number];

export function connectionLabel({ kind }: Evidence) {
  if (kind === "PAC") return "PAC contributions";
  if (kind === "Executive") return "Executive contributions";
  if (kind === "Employees") return "Employee contributions";
  if (kind === "Nonprofit") return "Nonprofit ties";
  return kind;
}

export function tieSummary(records: Evidence[]) {
  const kinds = [...new Set(records.map(connectionLabel))];
  const count = new Set(records.flatMap(record => record.sources.map(source => source.url))).size;
  return { kinds: kinds.join(" · "), count };
}

function Sources({ sources, showAll }: { sources: Evidence["sources"]; showAll: boolean }) {
  const links = sources.map(({ label, url }, index) => (
    <a key={index} className="inline-flex items-baseline gap-0.5 text-xs font-medium text-primary underline-offset-2 hover:underline"
      target="_blank" rel="noopener noreferrer" href={url}>
      {label}<ArrowUpRight size={12} className="shrink-0" aria-hidden />
    </a>
  ));
  if (showAll) return <div className="mt-1 flex flex-wrap gap-x-5 gap-y-2 py-1">{links}</div>;
  return sources.length > 3 ? (
    <details className="mt-1 text-xs">
      <summary className="w-fit font-medium text-primary">View {sources.length} records</summary>
      <div className="mt-1 grid justify-items-start gap-2">{links}</div>
    </details>
  ) : <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">{links}</div>;
}

export function BillTieRecord({ record, showAllSources = false }: { record: Evidence; showAllSources?: boolean }) {
  return (
    <div className="grid gap-1 py-3 text-[13px] leading-5 sm:grid-cols-[9rem_1fr] sm:gap-3">
      <span className="font-semibold">{record.kind}</span>
      <div>
        {record.role && <p className="font-medium text-muted-foreground">{record.role}</p>}
        <p>{record.text}</p>
        <Sources sources={record.sources} showAll={showAllSources} />
      </div>
    </div>
  );
}

export function BillTiePanel({ bill, ties, names, selection, choose, primaryKind }: Props) {
  const [rows, setRows] = useState<TechTie[]>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "nearest" });
  }, [selection]);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/bill-ties?bill=" + encodeURIComponent(bill.slug), { signal: controller.signal })
      .then(res => {
        if (!res.ok) throw new Error("Could not load records");
        return res.json();
      })
      .then((result: TechTie[]) => { if (!controller.signal.aborted) setRows(result); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [bill.slug, attempt]);
  const bySlug = new Map(rows?.map(row => [row.slug, row]));
  const visibleRows = rows && ties.slugs.flatMap(slug => bySlug.get(slug) ?? []);
  const active = visibleRows?.find(row => row.slug === selection);
  const records = primaryKind
    ? active?.records.toSorted((a, b) => Number(b.kind === primaryKind) - Number(a.kind === primaryKind))
    : active?.records;
  const all = selection === "all";
  const count = ties.slugs.length;
  const close = () => {
    document.querySelector<HTMLButtonElement>('[aria-controls="ties-' + bill.slug + '"][aria-expanded="true"]')?.focus();
    choose(null);
  };
  return (
    <section className="mt-2 rounded-lg border bg-muted/30 px-3 py-2 sm:px-5"
      aria-label={"Tech ties for " + bill.label} onKeyDown={e => { if (e.key === "Escape") close(); }}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3">
          <h3 ref={heading} tabIndex={-1} className="scroll-mt-24 font-semibold tracking-tight">{!all && selection ? names[selection] : "All tech ties"} · {bill.label}</h3>
          {!all && count > 1 && <button type="button" className="flex min-h-9 items-center text-xs font-medium text-primary hover:underline"
            onClick={() => choose("all")}><ChevronLeft aria-hidden size={14} />All {count} matches</button>}
        </div>
        <button type="button" className="flex size-10 shrink-0 items-center justify-center rounded-md hover:bg-muted"
          aria-label="Close tech ties" onClick={close}><X size={17} aria-hidden /></button>
      </div>
      <p className="mb-2 text-xs leading-5 text-muted-foreground">
        Introduced {bill.introduced}. Financial records can predate or follow the bill. They don’t establish influence or a conflict of interest.
      </p>
      {error ? <p role="alert" className="py-2 text-sm">Couldn’t load records.{" "}
        <button type="button" className="text-primary underline" onClick={() => { setError(false); setAttempt(a => a + 1); }}>Try again</button></p>
        : !visibleRows ? <p role="status" className="py-3 text-sm">Loading records…</p>
        : records ? <div className="divide-y border-t">{records.map((record, i) => <BillTieRecord key={i} record={record} />)}</div>
        : <div className="grid border-t sm:grid-cols-2 sm:gap-x-6">
            {visibleRows.map(row => (
              <button key={row.slug} type="button" onClick={() => choose(row.slug)}
                className="flex items-center gap-2 border-b py-2 text-left text-[13px] last:border-0 hover:text-primary">
                <BillTieMark slug={row.slug} name={names[row.slug]} />
                <span><span className="block font-semibold">{names[row.slug]}</span>
                  <span className="text-xs text-muted-foreground">{[...new Set(row.records.map(r => r.kind))].join(" · ")}</span>
                </span>
              </button>
            ))}
          </div>}
    </section>
  );
}

"use client";

import Link from "next/link";
import { ArrowUpRight, Search, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { CompanyFilters } from "@/components/company-priority";
import { FollowButton, useFollows } from "@/components/follow-button";
import { feedDate, feedHref, feedKinds, kindLabel, type FeedCoverage, type FeedResults, type FeedRow, type FeedSource, type FeedTarget } from "@/lib/feed-display";
import { followKey } from "@/lib/watchlist";

const action = "inline-flex items-center gap-0.5 text-[13px] font-medium text-primary hover:underline underline-offset-2 pointer-coarse:min-h-11";
const toolbar = "flex flex-wrap items-center gap-x-4 gap-y-1";

function Sources({ links }: { links: FeedSource[] }) {
  return links.map(({ label, url }) => url.startsWith("/") ? (
    <Link prefetch={false} key={url} href={url} className={action}>{label}</Link>
  ) : (
    <a key={url} href={url} target="_blank" rel="noreferrer" className={action}>
      {label}<ArrowUpRight aria-hidden size={13} className="shrink-0" />
    </a>
  ));
}

function profileLabel(t: FeedTarget) {
  if (t.kind === "bill") return "View bill";
  if (t.href.startsWith("/money/")) return "Committee profile";
  if (t.href.startsWith("/companies/")) return "Company profile";
  return t.name;
}

function Profile({ entry, primary = false }: { entry: FeedTarget; primary?: boolean }) {
  return (
    <div className="inline-flex min-w-0 flex-wrap items-center gap-x-4">
      <Link prefetch={false} href={entry.href} className={action}>{primary ? profileLabel(entry) : entry.name}</Link>
      <FollowButton {...entry} compact />
    </div>
  );
}

function Share({ row }: { row: FeedRow }) {
  const [status, setStatus] = useState("");
  async function copy() {
    const url = window.location.origin + feedHref(row.id);
    if (navigator.share) {
      try {
        await navigator.share({ title: row.title, url });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setStatus("Copied");
      window.setTimeout(() => setStatus(""), 2200);
    } catch {
      setStatus(url);
    }
  }
  if (status.startsWith("http")) return <input aria-label="Share this link" readOnly value={status} onFocus={(e) => e.target.select()} className="max-w-full border p-1 text-xs" />;
  return (
    <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-primary pointer-coarse:min-h-11" aria-live="polite">
      <Share2 size={13} aria-hidden />{status || "Share"}
    </button>
  );
}

export function FeedArticle({ row, detail = false }: { row: FeedRow; detail?: boolean }) {
  const [primary, ...others] = row.targets;
  const reference = row.reference ?? row.legislation?.label;
  const hasMore = !!(row.details.length || others.length || row.links.length);
  const monthOnly = row.date.length === 7;
  return (
    <article className="grid min-w-0 grid-cols-[auto_1fr] items-baseline gap-x-2 gap-y-1.5 py-5 wrap-anywhere min-[550px]:grid-cols-[74px_1fr] min-[550px]:py-6">
      <time dateTime={row.date} className="text-[12px] font-semibold text-muted-foreground min-[550px]:row-span-2 min-[550px]:text-sm">
        <span className="min-[550px]:hidden">{feedDate(row.date)}</span>
        <span className="hidden min-[550px]:block">{feedDate(row.date, true)}
          {!monthOnly && <span className="block text-xs font-normal">{row.date.slice(0, 4)}</span>}
        </span>
      </time>
      <div className="flex flex-wrap items-baseline gap-x-1.5 text-[12px] font-medium text-muted-foreground sm:text-[13px]">
        <span>{kindLabel(row.kind)}</span>
        {reference && <span>· {reference}</span>}
        <span className={row.status === "Reported" ? "text-amber-800" : ""}>· {row.status}</span>
      </div>
      <div className="col-span-2 min-w-0 min-[550px]:col-span-1 min-[550px]:col-start-2">
        {detail ? (
          <h1 className="font-heading text-2xl leading-tight font-extrabold tracking-tight sm:text-3xl">{row.title}</h1>
        ) : (
          <h2 className="font-heading text-[18px] leading-[1.32] font-bold tracking-[-0.015em]">
            <Link href={feedHref(row.id)} prefetch={false} className="hover:underline underline-offset-2">{row.title}</Link>
          </h2>
        )}
        <p className="mt-1.5 text-[15px] leading-6 text-foreground/80">{row.summary}</p>
        {row.matched?.map((reason) => <p key={reason} className="mt-1 text-sm font-medium">{reason}</p>)}
        <div className={"mt-2.5 " + toolbar}>
          <Sources links={row.sources} />
          {primary && <Profile entry={primary} primary />}
          <Share row={row} />
        </div>
        {hasMore && (
          <details open={detail || undefined} className="mt-1.5">
            <summary className="w-fit cursor-pointer py-1 text-[13px] font-semibold text-primary hover:underline pointer-coarse:py-3">
              {row.detailLabel || (row.kind === "legislation" ? "Bill details" : "More details")}
            </summary>
            <div className="mt-1.5 space-y-2 border-l-2 border-primary/25 pl-3 text-sm leading-relaxed text-foreground/85">
              {row.details[0] && <p>{row.details[0]}</p>}
              {row.links.length > 0 && <div className={toolbar}><Sources links={row.links} /></div>}
              {row.details.slice(1).map((text, i) => <p key={i}>{text}</p>)}
              {others.length > 0 && <div className="grid gap-1">{others.map((entry) => <Profile key={followKey(entry)} entry={entry} />)}</div>}
            </div>
          </details>
        )}
      </div>
    </article>
  );
}

function Coverage({ coverage }: { coverage: FeedCoverage[] }) {
  return (
    <details className="group">
      <summary className="w-fit cursor-pointer py-2 text-[13px] text-muted-foreground hover:text-foreground">Coverage &amp; dates</summary>
      <dl className="mb-4 grid gap-3 border-l-2 pl-4 text-[13px] leading-5 text-muted-foreground">
        {coverage.map(({ kind, scope, latest, retrieved }) => (
          <div key={kind}>
            <dt className="font-semibold text-foreground">{kindLabel(kind)} · Latest {feedDate(latest)}{retrieved && " · Retrieved " + feedDate(retrieved)}</dt>
            <dd>{scope}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

const empty: FeedResults = { rows: [], total: 0 };

function Results({ query, first, coverage }: { query: string; first?: FeedResults; coverage?: FeedCoverage[] }) {
  const [results, setResults] = useState(first);
  const [offset, setOffset] = useState(0);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const loading = !results || (offset > 0 && offset === results.rows.length);
  // This component is keyed by the filter string. Switching filters cancels
  // in-flight pages, resets pagination and immediately restores the SSR page.
  useEffect(() => {
    if (first && offset === 0) return;
    const controller = new AbortController();
    const timeout = setTimeout(async () => {
      try {
        const response = await fetch("/feed/updates", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...JSON.parse(query), offset }), signal: controller.signal,
        });
        if (!response.ok) throw new Error("Unable to load feed");
        const next: FeedResults = await response.json();
        if (!controller.signal.aborted) setResults((prev) =>
          offset && prev ? { ...next, rows: [...prev.rows, ...next.rows] } : next);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }, offset ? 0 : 160);
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [first, query, offset, retry]);
  const { rows, total } = results ?? empty;
  return (
    <>
      <div className="mt-1 flex flex-wrap items-start justify-between gap-x-2 border-b text-[13px] text-muted-foreground">
        <p role="status" className="py-2">{failed ? "Couldn’t load updates." : loading ? "Loading updates…" :
          total ? total.toLocaleString("en-US") + (total === 1 ? " update" : " updates") + " · Newest first" : "No matching updates."}</p>
        {failed && <button type="button" className={action} onClick={() => { setFailed(false); setRetry(retry + 1); }}>Try again</button>}
        {coverage && <Coverage coverage={coverage} />}
      </div>
      <ol className="divide-y">
        {rows.map((row) => <li id={row.id} key={row.id}><FeedArticle row={row} /></li>)}
      </ol>
      {total > rows.length && !failed && (
        <button type="button" className="w-full rounded-md border py-3 text-sm font-semibold hover:bg-muted" disabled={loading} onClick={() => setOffset(rows.length)}>
          {loading ? "Loading…" : "Show more (" + (total - rows.length).toLocaleString("en-US") + " remaining)"}
        </button>
      )}
    </>
  );
}

export function FeedList({ initial, coverage, watch = false }: {
  initial?: FeedResults; coverage?: FeedCoverage[]; watch?: boolean;
}) {
  const follows = useFollows().filter((entry) => entry.kind !== "insight");
  const [following, setFollowing] = useState(watch);
  const [q, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [companies, setCompanies] = useState<string[]>([]);
  const query = JSON.stringify({ q: q.trim(), kind, companies, following: following ? follows.map(followKey) : undefined });
  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {!watch && <div className="flex gap-5">
          {["All", "Following"].map((label, i) => (
            <button key={label} type="button" aria-pressed={following === Boolean(i)} onClick={() => setFollowing(Boolean(i))}
              className="min-h-11 border-b-2 border-transparent text-sm font-semibold text-muted-foreground aria-pressed:border-primary aria-pressed:text-primary">{label}</button>
          ))}
        </div>}
        <div className="flex w-full gap-2 sm:w-auto sm:grow sm:justify-end">
          <label className="relative flex min-w-0 grow items-center sm:max-w-72">
            <Search aria-hidden size={16} className="pointer-events-none absolute left-3 text-muted-foreground" />
            <input type="search" maxLength={300} value={q} onChange={(e) => setQuery(e.target.value)} placeholder="Search feed" aria-label="Search feed"
              className="h-11 w-full min-w-0 rounded-md border pr-2 pl-9 text-base sm:h-10 sm:text-sm" />
          </label>
          <select aria-label="Filter by type" value={kind} onChange={(e) => setKind(e.target.value)}
            className="h-11 w-[42%] max-w-40 min-w-0 rounded-md border bg-background px-2 text-sm sm:h-10 sm:w-40">
            <option value="">All types</option>
            {Object.entries(feedKinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
      </div>
      {!watch && <div className="sm:mt-3"><CompanyFilters selected={companies} onChange={setCompanies} /></div>}
      {(kind || q) && <button type="button" className={action + " py-2"} onClick={() => { setQuery(""); setKind(""); setCompanies([]); }}>Clear filters</button>}
      {following && !follows.length ? (
        <p className="mt-2 border-t py-5 text-sm">Follow companies, bills or members to see their updates. <Link href="/watch" className={action}>Find suggestions →</Link></p>
      ) : (
        <Results key={query} query={query} first={!following && !q.trim() && !kind && !companies.length ? initial : undefined} coverage={coverage} />
      )}
    </div>
  );
}

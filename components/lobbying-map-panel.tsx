import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { MapLogo } from "./lobbying-diagram";
import { formatDateShort } from "@/lib/format";
import { withQuery } from "@/lib/query";
import type { Entity, Network, Ranking } from "@/lib/lobbying-map-view";
import type { MapLink } from "@/lib/lobbying-map-types";
import styles from "./lobbying-map.module.css";

type PanelProps = {
  graph: Network;
  ranking: Ranking;
  quarter: number;
  onSelect: (node?: Entity) => void;
};

export function MapRanking({ graph, ranking, onSelect, onSearch }: PanelProps & { onSearch: () => void }) {
  const [query, setQuery] = useState("");
  const [start, setStart] = useState(0);
  const text = query.trim().toLowerCase();
  const matches = text ? ranking.ordered.filter((node) =>
    [node.name, node.shortName].some((name) => name.toLowerCase().includes(text))
    || (node.kind === "company" && node.links.some((link) =>
      link.reports.some((report) => report.client.toLowerCase().includes(text))))
  ) : ranking.firms;
  const limit = 8;
  const first = start >= matches.length ? 0 : start;
  const maximum = ranking.leaders.length ? ranking.count(ranking.leaders[0]) : 1;
  function search(value: string) {
    setStart(0);
    setQuery(value);
    onSearch();
  }

  return (
    <>
      <div className={styles.search}>
        <Search size={17} aria-hidden />
        <input type="search" aria-label="Search firms and companies" placeholder="Search firms and companies"
          value={query} onChange={(e) => search(e.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter" && text && matches.length) onSelect(matches[0]); }} />
        {query && <button aria-label="Clear search" onClick={() => search("")}><X size={17} /></button>}
      </div>
      <div className={styles.listHeading}>
        <h2>{text ? `${matches.length} result${matches.length === 1 ? "" : "s"}` : "Lobbying firms"}</h2>
        <span>{text ? "Shared connections" : "Shared clients"}</span>
      </div>
      {matches.length === 0 && <p className="py-5 text-sm text-muted-foreground">
        {text ? "No matching firms or companies in these four quarters." : "No clients shared in this period."}
      </p>}
      <ol>
        {matches.slice(first, first + limit).map((node) => {
          const n = ranking.count(node);
          const company = node.kind === "company";
          const rank = ranking.firms.findIndex((firm) => ranking.count(firm) === n) + 1;
          return (
            <li key={node.id}>
              <button onClick={() => onSelect(node)} title={node.name}
                className={styles.rank} data-leading={ranking.leaders.includes(node)}>
                {text ? <span>{company ? <MapLogo node={node} /> : <span className={styles.firmKey} />}</span>
                  : <span className="text-sm text-muted-foreground">{rank}</span>}
                <span className="min-w-0 flex-1 text-left font-semibold wrap-anywhere">{node.shortName}
                  {text && <small className="block text-xs font-normal text-muted-foreground">{company ? "Tech client" : "Lobbying firm"}</small>}
                </span>
                {!text && <span className={styles.meter}><span style={{ width: `${n / maximum * 100}%` }} /></span>}
                <b>{n}</b>
              </button>
            </li>
          );
        })}
      </ol>
      {matches.length > limit && <div className={styles.paging}>
        <span aria-live="polite">{first + 1}–{Math.min(matches.length, first + limit)} of {matches.length} {text ? "results" : "firms"}</span>
        <button aria-label="Previous results" disabled={!first} onClick={() => setStart(first - limit)}><ChevronLeft size={18} /></button>
        <button aria-label="Next results" disabled={first + limit >= matches.length} onClick={() => setStart(first + limit)}><ChevronRight size={18} /></button>
      </div>}
      {!text && <span className="sr-only">Search all {graph.nodes.size} firms and companies, including those without shared clients.</span>}
    </>
  );
}

export function MapDetails({ graph, ranking, quarter, onSelect, node, visible }: PanelProps & { node: Entity; visible: MapLink[] }) {
  const [more, setMore] = useState(false);
  const firm = node.kind === "firm";
  const { periods } = graph.data;
  const period = periods[quarter] ?? periods[3];
  const href = withQuery(`/${firm ? "firms" : "companies"}/${node.slug}`, {
    scope: "tech-company", chamber: "congress", period: period.id,
    window: quarter < 0 ? "trailing4" : "quarter", tab: firm ? undefined : "relationships",
  });
  const byName = (a: MapLink, b: MapLink) => graph.other(node, a).name.localeCompare(graph.other(node, b).name, "en");
  const matches = node.links.filter(ranking.shared).sort((a, b) => Number(visible.includes(b)) - Number(visible.includes(a)) || byName(a, b));
  const others = node.links.filter((l) => !ranking.shared(l))
    .sort((a, b) => Number(ranking.reported(b)) - Number(ranking.reported(a)) || byName(a, b));

  function record(link: MapLink) {
    const counterpart = graph.other(node, link);
    const active = link.reports.filter((r) => quarter < 0 || r.quarter === quarter);
    const history = quarter < 0 ? [] : link.reports.filter((r) => r.quarter !== quarter);
    return (
      <div className={styles.record} key={counterpart.id}>
        <button onClick={() => onSelect(counterpart)} title={counterpart.name} aria-label={`Explore ${counterpart.shortName}`}>
          {firm && <MapLogo node={counterpart} />}
          {counterpart.shortName}
        </button>
        <details>
          <summary aria-label={`Reports for ${counterpart.shortName}`}>
            {active.length ? `${active.length} report${active.length === 1 ? "" : "s"}` : "Other quarters"} <ChevronDown size={14} />
          </summary>
          <div className={styles.filings}>
            {!firm && <p className="font-semibold wrap-anywhere">{counterpart.name}</p>}
            {[...active, ...history].map((report, i) => (
              <div key={report.url} data-current={quarter === report.quarter}>
                {i === active.length && active.length > 0 && <p className="mb-2 font-semibold">Other quarters</p>}
                <div className="flex flex-wrap justify-between gap-x-1">
                  <strong>{periods[report.quarter].label}</strong>
                  <span>{link.shared & (1 << report.quarter) ? "Shared" : "No overlap"}</span>
                </div>
                <p className="wrap-anywhere">{report.client}</p>
                <a href={report.url} target="_blank" rel="noreferrer">
                  {report.posted ? `Filed ${formatDateShort(report.posted)}` : "Original filing"} <ArrowUpRight size={14} />
                </a>
              </div>
            ))}
          </div>
        </details>
      </div>
    );
  }
  return (
    <section className={styles.details}>
      <div className="flex items-center justify-between gap-2">
        <button className="min-h-11 text-sm font-semibold text-primary hover:underline" onClick={() => onSelect()}>← All firms</button>
        <Link className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline" href={href}>
          {firm ? "Firm" : "Company"} profile <ChevronRight size={15} />
        </Link>
      </div>
      <h2 className="font-heading mt-2 flex items-center gap-2 text-[23px] leading-tight font-extrabold">
        {!firm && <MapLogo node={node} />}{node.shortName}
      </h2>
      {node.shortName !== node.name && <p className="mt-1 text-xs text-muted-foreground wrap-anywhere">{node.name}</p>}
      <h3 className="mt-4 mb-2 text-sm font-semibold">
        {firm ? "Shared clients" : "Firms with overlap"} · {matches.length}
      </h3>
      {matches.length ? matches.slice(0, more ? undefined : 6).map(record)
        : <p className="mb-3 text-sm text-muted-foreground">No same-quarter overlap {quarter < 0 ? "in these four quarters" : "in " + period.label}.</p>}
      {matches.length > 6 && <button className="min-h-11 text-sm font-semibold text-primary hover:underline"
        aria-expanded={more} onClick={() => setMore(!more)}>{more ? "Show fewer" : `Show all ${matches.length}`}</button>}
      {others.length > 0 && (
        <details className={styles.history} open={!matches.length}>
          <summary>Other reported work · {others.length}<ChevronDown size={15} /></summary>
          <p className="mb-3 text-xs leading-5 text-muted-foreground">These relationships had no same-quarter overlap in the selected period. Expand a row for the full four-quarter history.</p>
          {others.map(record)}
        </details>
      )}
    </section>
  );
}

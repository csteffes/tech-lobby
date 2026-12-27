"use client";

import { ChevronLeft, ChevronRight, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRef, useState, useSyncExternalStore } from "react";
import { ExactValue } from "@/components/exact-value";
import { FilterSelect } from "@/components/filter-select";
import { HeatLegend, tileName, TrendTiles } from "@/components/trend-heatmap";
import { TrendInspector } from "@/components/trend-inspector";
import { TrendsTable } from "@/components/trends-table";
import type { Chamber } from "@/lib/directory";
import { formatMoney, formatRankedMoney, SCOPE_OPTIONS } from "@/lib/format";
import { withQuery } from "@/lib/query";
import type { TrendExplorer as ExplorerData } from "@/lib/trend-explorer";
import { signedChange, trendRanking, type TrendMetric } from "@/lib/trend-map";
import type { TrendBoard, TrendWindowId } from "@/lib/trends";
import "./trend-explorer.css";

type Props = {
  board: Pick<TrendBoard, "scope" | "periodId" | "window" | "amount" | "amountPct" | "windowsComplete"
    | "priorLabel" | "currentLabel" | "series" | "filings" | "priorFilings">;
  data: ExplorerData;
  chamber: Chamber;
  periods: { id: string; label: string; trailing: boolean }[];
  windows: { id: TrendWindowId; label: string }[];
};

const phone = "(max-width: 639px)";
function subscribe(listener: () => void) {
  const media = matchMedia(phone);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

const contacts = { congress: "Congress", any: "All federal", house: "House", senate: "Senate" };
const names = {
  "tech-company": "tech companies and venture firms",
  "tech-all": "tech companies, venture firms and trade groups",
  "tech-association": "tech trade groups",
  all: "organizations",
};
const contactText = {
  congress: "and list the House or Senate",
  house: "and list the House",
  senate: "and list the Senate",
  any: "across all federal contacts",
};

function SummaryStat({ label, value, change, history, prior, spending = false }: {
  label: string; value: number; change: number | null; history: number[]; prior: string | null; spending?: boolean;
}) {
  const low = Math.min(...history);
  const range = Math.max(1, Math.max(...history) - low);
  const points = history.map((n, i) => [2 + 72 * i / Math.max(history.length - 1, 1), 32 - (n - low) * 26 / range]);
  return (
    <div className="tm-stat">
      <span>{label}</span>
      <strong>{spending ? <ExactValue detail={formatMoney(value)}>{formatRankedMoney(value)}</ExactValue> : value.toLocaleString("en-US")}</strong>
      {prior && change !== null && (
        <span data-direction={Math.sign(change)}>{signedChange(change, spending)} vs {prior}</span>
      )}
      {points.length > 1 && (
        <svg viewBox="0 0 78 38" aria-hidden="true">
          <polyline fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" points={points.join(" ")} />
          <circle fill="currentColor" cx="74" cy={points.at(-1)![1]} r="3" />
        </svg>
      )}
    </div>
  );
}

export function TrendExplorer({ board, data, chamber, periods, windows }: Props) {
  const { periodId: period, scope, window: range, currentLabel, windowsComplete } = board;
  const params = useSearchParams();
  const mobile = useSyncExternalStore(subscribe, () => matchMedia(phone).matches, () => false);
  const inspector = useRef<HTMLElement>(null);
  const [filters, setFilters] = useState(false);
  const metric: TrendMetric = params.get("metric") === "bills" ? "bills" : "spending";
  const size = Number(params.get("top"));
  const limit = size === 12 || size === 20 ? size : mobile ? 12 : 20;
  const { leaders, dollars, uniqueBills, increases } = trendRanking(data.rows, metric, limit);
  const selected = params.get("company");
  const peerSlug = params.get("compare");
  const company = selected ? data.rows.find(row => row.slug === selected)
    : increases.find(({ row }) => leaders.includes(row))?.row ?? leaders[0] ?? data.rows[0];
  const peer = peerSlug && peerSlug !== company?.slug ? data.rows.find(row => row.slug === peerSlug) ?? null : null;
  const priorLabel = windowsComplete ? board.priorLabel : null;
  const shortPrior = range === "qoq" && priorLabel && priorLabel.slice(-4) === currentLabel.slice(-4) ? priorLabel.slice(0, 2) : priorLabel;
  const index = periods.findIndex(p => p.id === period);
  const spending = metric === "spending";
  const familiar = scope === "tech-company" && range === "qoq" && (chamber === "congress" || chamber === "any");
  const detailKey = [period, scope, chamber, range].join(":");
  const directory = { period, scope, chamber, window: range === "qoq" || range === "yoy" ? "quarter" : range };

  // Server filters select the filings. Changes to the local view only update the URL.
  function href(changes: Record<string, string | null>) {
    return withQuery("/trends", {
      period, scope, chamber, window: range, metric: spending ? null : metric,
      top: size === 12 || size === 20 ? size : null, company: selected, compare: peerSlug, ...changes,
    });
  }
  function update(changes: Record<string, string | null>) {
    window.history.replaceState(null, "", href(changes));
  }
  function inspect(slug: string, fromDirectory = false) {
    update({ company: slug, compare: null });
    const target = inspector.current;
    if (target && (fromDirectory || window.matchMedia("(max-width: 959px)").matches)) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "start" });
    }
  }
  function arrow(step: -1 | 1) {
    const target = periods[index + step];
    const Icon = step < 0 ? ChevronLeft : ChevronRight;
    const label = step < 0 ? "Previous quarter" : "Next quarter";
    if (!target || (range === "trailing4" && !target.trailing)) {
      return <span aria-disabled="true" role="link" aria-label={label}><Icon size={18} aria-hidden /></span>;
    }
    return <Link href={href({ period: target.id })} scroll={false} prefetch={false} aria-label={label} title={target.label}>
      <Icon size={18} aria-hidden />
    </Link>;
  }
  const options = (key: string, entries: {id: string; label: string}[]) => entries.map(({id, label}) => ({
    value: id, label, href: href({ [key]: id, ...(key === "scope" ? {company: null, compare: null} : {}) }),
  }));
  return (
    <>
      <section className="tm" aria-labelledby="trends-title">
        <div className="tm-mast">
          <h1 className="font-heading" id="trends-title">Lobbying trends</h1>
          <div className="tm-actions">
            <button type="button" className="tm-settings" aria-label="More filters" aria-expanded={filters}
              aria-controls="trend-filters" onClick={() => setFilters(!filters)} title="More filters">
              <SlidersHorizontal size={16} aria-hidden />
            </button>
            <nav aria-label="Reporting quarter">{arrow(-1)}<strong aria-live="polite">{periods[index]?.label}</strong>{arrow(1)}</nav>
          </div>
        </div>
        <p className="tm-description">
          {data.rows.length.toLocaleString("en-US")} {names[scope]} whose filings mention AI {contactText[chamber]}.
          {range !== "qoq" && <strong> {currentLabel}{range === "yoy" ? " · Year over year" : ""}</strong>}
        </p>
        <div id="trend-filters" hidden={!filters} className="tm-filters">
          <FilterSelect label="Organizations" value={scope} options={options("scope", [...SCOPE_OPTIONS, { id: "tech-association", label: "Trade groups" }])} />
          <FilterSelect label="Contact" value={chamber} options={options("chamber", Object.entries(contacts).map(([id, label]) => ({id, label})))} />
          <FilterSelect label="Ending quarter" value={period} options={options("period", periods.filter(p => range !== "trailing4" || p.trailing).reverse())} />
          <FilterSelect label="Comparison" value={range} options={options("window", windows)} />
        </div>
        <div className="tm-summary">
          <div className="tm-stats" aria-live="polite">
            <SummaryStat label="All-issue lobbying" value={board.amount} prior={shortPrior} change={board.amountPct}
              history={board.series.map(p => p.amount)} spending />
            <SummaryStat label="Filings" value={board.filings} prior={shortPrior} change={board.filings - board.priorFilings}
              history={board.series.map(p => p.filings)} />
            <SummaryStat label="Bills named" value={data.billCount} prior={shortPrior}
              change={data.priorBillCount === null ? null : data.billCount - data.priorBillCount} history={data.periods.map(p => p.bills)} />
          </div>
          <div className="tm-segment" role="group" aria-label="Federal contacts">
            {(["congress", "any"] as const).map(id => (
              <Link key={id} href={href({chamber:id})} prefetch={false} scroll={false} aria-current={id === chamber ? "true" : undefined}>{contacts[id]}</Link>
            ))}
            {chamber !== "congress" && chamber !== "any" && <span aria-current="true">{contacts[chamber]}</span>}
          </div>
        </div>
        {!windowsComplete && <p className="tm-muted mt-3">{range === "trailing4"
          ? "Four earlier quarters are needed to compare these totals." : "No earlier period for this comparison."}</p>}
        <div className="tm-layout">
          <div className="tm-left">
            <div className="tm-controls">
              <div className="tm-segment" role="group" aria-label="Rank by">
                {(["spending","bills"] as const).map(id => (
                  <button key={id} type="button" aria-pressed={metric === id} onClick={() => update({metric:id})}>
                    {id === "spending" ? "Spending" : "Bills named"}
                  </button>
                ))}
              </div>
              <div className="tm-segment" role="group" aria-label="Companies shown">
                {[12,20].map(n => <button key={n} type="button" aria-pressed={limit === n} onClick={() => update({top:String(n)})}>Top {n}</button>)}
              </div>
            </div>
            {leaders.length ? (
              <>
                <div className="tm-map tm-box" data-limit={limit} role="group" aria-label={spending ? "Spending by organization" : "Bills named by organization"}>
                  <TrendTiles rows={leaders} selected={company?.slug} onSelect={inspect} metric={metric} priorLabel={priorLabel} />
                </div>
                <div className="tm-caption">
                  <span aria-live="polite">
                    {spending ? <><strong>{formatRankedMoney(dollars)} shown</strong> · {(100 * dollars / board.amount).toFixed(1)}% of {formatRankedMoney(board.amount)}</>
                      : <><strong>{uniqueBills} of {data.billCount}</strong> distinct bills named by these organizations</>}
                  </span>
                  <HeatLegend priorLabel={shortPrior} hasMissing={leaders.some(row => spending ? row.pct === null : row.priorBills === null)} />
                </div>
              </>
            ) : <p className="tm-empty">{spending ? "No reported spending" : "No tracked bills named"} for these filters.</p>}
            {increases.length > 0 && <div className="tm-increases">
              <strong>{spending ? "Largest dollar increases" : "Largest increases in bills named"}</strong>
              {increases.map(({row, delta}) => (
                <button type="button" key={row.slug} aria-controls="trend-details" onClick={() => inspect(row.slug)}>
                  {tileName(row)} +{spending ? formatRankedMoney(delta) : delta}
                </button>
              ))}
            </div>}
          </div>
          <section ref={inspector} tabIndex={-1} className="tm-details" id="trend-details" aria-label="Company details">
            {company ? <>
              {peerSlug && !peer && <p role="status" className="tm-muted mb-3">No matching comparison for these filters.
                <button type="button" className="ml-1 text-primary" onClick={() => update({compare:null})}>Clear</button></p>}
              <TrendInspector key={detailKey + company.slug} company={company} peer={peer} data={data} context={directory}
                currentLabel={currentLabel} priorLabel={priorLabel} window={range}
                onPeer={slug => update({company:company.slug, compare:slug})} />
            </> : <div className="tm-empty" role="status">
              No matching filings for {selected ? "this organization" : "these filters"} in {currentLabel}.
              {leaders.length > 0 && <button type="button" className="block mt-2 text-primary" onClick={() => update({company:null, compare:null})}>Show a leading organization</button>}
            </div>}
          </section>
        </div>
        <p className="tm-source">
          Tile size shows {spending ? "total spending" : "distinct bills named"}{priorLabel ? `, and color shows the change from ${priorLabel}` : ""}.
          Federal lobbying totals cover all issues. We use company expenses when available and outside firms’ fees otherwise.
          A bill mention shows neither a position nor spending on that bill.
          {!spending && " Each bill number counts once per organization. Spending breaks ties."}
          {" "}<Link className="text-primary" href="/method">How we count</Link>
        </p>
      </section>
      <section className="min-w-0 space-y-3" id="rankings">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-heading text-2xl font-extrabold">{familiar ? "All tech companies and venture firms" : "Organization rankings"}</h2>
          <Link className="home-link" href={withQuery("/companies", directory)}>Companies directory →</Link>
        </div>
        <TrendsTable key={detailKey} rows={data.rows} onInspect={slug => inspect(slug, true)} amountLabel={currentLabel} prior={priorLabel}
          context={directory} />
      </section>
    </>
  );
}

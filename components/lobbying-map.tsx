"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Check, ChevronLeft, ChevronRight, Link2, Maximize2, Minimize2, Pause, Play, Waves } from "lucide-react";
import { FilterSelect } from "@/components/filter-select";
import { FeaturedCompanyStrip } from "@/components/company-priority";
import { LobbyingDiagram } from "@/components/lobbying-diagram";
import { MapDetails, MapRanking, plural, type Navigate, type Selection } from "@/components/lobbying-map-panel";
import { NetworkSearch } from "@/components/lobbying-map-search";
import { NetworkChanges } from "@/components/lobbying-map-changes";
import { NetworkResearch } from "@/components/network-research";
import { currentCompanySlug } from "@/lib/company-aliases";
import type { NetworkResearchData } from "@/lib/network-research-view";
import { compareCompanies, featuredNetworkCompanies, mapView, networkFor, pageSize, profileUrl, rankNetwork, suggestedPairs, type Entity } from "@/lib/lobbying-map-view";
import type { LobbyingMapData, MapPeriod } from "@/lib/lobbying-map-types";
import { withQuery } from "@/lib/query";
import styles from "./lobbying-map.module.css";

const motionQuery = "(prefers-reduced-motion: reduce)";
function subscribeMotion(callback: () => void) {
  const media = window.matchMedia(motionQuery);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

function mapUrl(period: string, quarter: string, { node, second, detail, all, page, list }: Selection) {
  return withQuery("/research/lobbying-map", {
    period, quarter, firm: node?.kind === "firm" ? node.slug : undefined,
    company: node?.kind === "company" ? node.slug : undefined, compare: second?.slug,
    detail: detail?.id, all: all ? 1 : undefined, page: page && page > 1 ? page : undefined,
    list: list || undefined,
  });
}

export function LobbyingMap({ data, windows, research }: {
  data: LobbyingMapData; windows: MapPeriod[]; research: NetworkResearchData;
}) {
  const graph = useMemo(() => networkFor(data), [data]);
  const pairs = useMemo(() => suggestedPairs(graph), [graph]);
  const params = useSearchParams();
  const { periods } = data;
  const end = periods[3].id;
  const company = (slug: string | null) => graph.nodes.get("company:" + currentCompanySlug(slug ?? ""));
  const selected = graph.nodes.get("firm:" + params.get("firm")) ?? company(params.get("company"));
  const compare = company(params.get("compare"));
  const second = selected?.kind === "company" && selected !== compare ? compare : undefined;
  const pair = useMemo(() => selected && second ? compareCompanies(graph, selected, second) : undefined, [graph, selected, second]);
  // A missing quarter or "all" selects the full four-quarter window (-1).
  const quarter = periods.findIndex((p) => p.id === params.get("quarter"));
  const ranking = useMemo(() => rankNetwork(graph, quarter), [graph, quarter]);
  const hub = selected ?? ranking.leaders[0] ?? ranking.ordered.find((e) => e.kind === "firm" && e.links.some(ranking.reported)) ?? ranking.ordered[0];
  let all = params.get("all") === "1";
  const list = Math.max(0, Math.trunc(Number(params.get("list"))) || 0);
  const detailId = params.get("detail") ?? "";
  const target = detailId.startsWith("company:") ? company(detailId.slice("company:".length)) : graph.nodes.get(detailId);
  // A direct filing link may point at a sole report or a later page of firms.
  let view = mapView(graph, hub, quarter, Number(params.get("page")), all);
  if (!pair && target && view.entries.some((e) => e.node === target) && !view.edges.some((e) => e.node === target)) {
    all = true;
    const full = mapView(graph, hub, quarter, 1, true);
    const index = full.visible.findIndex((e) => e.node === target);
    view = mapView(graph, hub, quarter, 1 + Math.floor(index / pageSize), true);
  }
  const detail = target && (pair ? pair.at(quarter).some((f) => f.node === target)
    : target === hub || view.entries.some((e) => e.node === target)) ? target : undefined;
  const showPanel = !!detail || (!pair && hub.kind === "company");
  const current: Selection = { node: selected, second, all, page: view.current, detail, list };
  const [playing, setPlaying] = useState(false);
  const [drift, setDrift] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [copy, setCopy] = useState("");
  const reduced = useSyncExternalStore(subscribeMotion, () => matchMedia(motionQuery).matches, () => true);
  const stage = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const explorer = useRef<HTMLDivElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef<{ to: "panel" | "plot" | "back"; id?: string } | null>(null);
  const activeQuarter = periods[quarter]?.id ?? "all";
  const canonical = mapUrl(end, activeQuarter, current);

  function focusSelection() {
    const focus = moveFocus.current;
    if (!focus) return;
    moveFocus.current = null;
    const element = focus.to === "panel" ? panel.current?.querySelector<HTMLElement>("[data-back]") ?? panel.current
      : focus.to === "back" && focus.id ? stage.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(focus.id)}"]`) ?? stage.current
      : stage.current;
    element?.focus({ preventScroll: true });
    element?.scrollIntoView({ block: "nearest" });
  }
  useEffect(focusSelection, [params]);

  const go: Navigate = (selection, focus) => {
    setPlaying(false);
    if (focus) moveFocus.current = { to: focus, id: detail?.id };
    const q = selection.quarter ?? quarter;
    const url = mapUrl(end, periods[q]?.id ?? "all", selection);
    if (url === window.location.pathname + window.location.search) focusSelection();
    else window.history.pushState(null, "", url);
    if (!focus && selection.quarter == null && stage.current && stage.current.getBoundingClientRect().bottom < 160) {
      stage.current.scrollIntoView({ block: "start" });
    }
  };
  function pick(q: number) {
    go({ node: selected, second, quarter: q, all, detail: selected ? detail : undefined });
  }
  function back() {
    go(detail ? { ...current, detail: undefined } : {}, "back");
  }
  function explore(node: Entity) { go({ node }, "plot"); }
  function compareWith(node?: Entity) {
    const left = node ?? pairs[0]?.left ?? graph.nodes.get("company:" + data.companies[0].slug)!;
    const match = pairs.find((p) => p.left === left || p.right === left);
    const right = match ? (match.left === left ? match.right : match.left)
      : ranking.ordered.find((e) => e.kind === "company" && e !== left);
    go({ node: left, second: right });
  }

  const nextFrame = mapUrl(end, periods[quarter + 1]?.id ?? end, { node: selected, second, all });
  useEffect(() => {
    if (!playing) return;
    const stop = () => setPlaying(false);
    document.addEventListener("visibilitychange", stop);
    window.addEventListener("popstate", stop);
    const timer = window.setTimeout(() => {
      if (quarter >= 2) stop();
      window.history.replaceState(null, "", nextFrame);
    }, 2800);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", stop);
      window.removeEventListener("popstate", stop);
    };
  }, [playing, quarter, nextFrame]);
  useEffect(() => {
    if (!expanded) return;
    const original = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = original; };
  }, [expanded]);
  useEffect(() => {
    if (!copy) return;
    const timer = setTimeout(() => setCopy(""), 2600);
    return () => clearTimeout(timer);
  }, [copy]);

  const shared = view.shared.length;
  const mode = !!pair;
  const caption = pair ? `${plural(pair.at(quarter).length, "firm")} in common`
    : hub.kind === "firm" ? `${plural(shared, "shared client")} · ${view.entries.length} total`
    : plural(view.entries.length, "reporting firm");
  const panelProps = { graph, hub, pair, ranking, quarter, go, view };
  const playLabel = playing ? "Pause playback" : quarter === 3 ? "Replay quarters" : "Play quarters";

  return (
    <div className={styles.root}>
      <div className={styles.heading}>
        <div>
          <h1 className="font-heading text-[clamp(1.75rem,8vw,2.75rem)] leading-[1.06] font-extrabold">The Lobbying Network</h1>
          <p>Tech companies and venture firms · AI-related federal reports listing Congress</p>
        </div>
        <FilterSelect label="Four-quarter window" compact value={end} options={windows.map((win) => ({
          value: win.id, label: win.label, href: mapUrl(win.id, quarter < 0 ? "all" : win.id, { node: selected, second }),
        }))} />
      </div>
      {((!selected && (params.has("firm") || params.has("company"))) || (!second && params.has("compare"))) &&
        <p role="status" className="mb-4 text-sm">That selection is unavailable in this window. Choose a firm or two different companies.</p>}
      <div ref={explorer} className={styles.explorer} data-expanded={expanded} role={expanded ? "dialog" : undefined}
        aria-modal={expanded || undefined} aria-label={expanded ? "The Lobbying Network" : undefined}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setPlaying(false);
            if (expanded) { setExpanded(false); expandButton.current?.focus(); }
            else if (detail || selected) back();
          }
          if (e.key === "Tab" && expanded) {
            const controls = Array.from(explorer.current!.querySelectorAll<HTMLElement>("button:enabled, a, input, summary"))
              .filter((el) => el.tabIndex >= 0 && el.getClientRects().length);
            if (e.shiftKey && document.activeElement === controls[0]) { e.preventDefault(); controls.at(-1)?.focus(); }
            else if (!e.shiftKey && document.activeElement === controls.at(-1)) { e.preventDefault(); controls[0]?.focus(); }
          }
        }}>
        <div className={styles.tools}>
          <div role="group" aria-label="Explore overlaps" className={styles.modes}>
            <button aria-pressed={!mode && hub.kind === "firm"} onClick={() => go({})}>Leading firms</button>
            <button aria-pressed={mode} disabled={data.companies.length < 2}
              onClick={() => !mode && compareWith(hub.kind === "company" ? hub : undefined)}>Compare companies</button>
          </div>
          <div className={styles.timeline} role="group" aria-label="Reporting quarter">
            <button className={styles.play} aria-label={playLabel} title={playLabel} onClick={() => {
              if (playing) return setPlaying(false);
              window.history.pushState(null, "", mapUrl(end, periods[quarter < 0 || quarter === 3 ? 0 : quarter].id, { node: selected, second, all }));
              setPlaying(true);
            }}>{playing ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}</button>
            <button aria-pressed={quarter === -1} onClick={() => pick(-1)}>Last 4 <small>quarters</small></button>
            {periods.map(({ id, label }, i) => (
              <button key={id} aria-label={label} aria-pressed={quarter === i} onClick={() => pick(i)}>
                {label.slice(0, 2)} <small>’{label.slice(-2)}</small>
              </button>
            ))}
          </div>
        </div>
        {!pair && <FeaturedCompanyStrip caption="Reporting firms"
          companies={featuredNetworkCompanies(graph, ranking).map(({ node, name, firms }) => ({
            slug: node.slug, name, detail: firms ? plural(firms, "firm") : "No report",
            selected: hub === node,
            onSelect: () => hub === node ? go({}) : explore(node),
          }))} />}
        <div className={styles.workspace}>
          <div ref={stage} tabIndex={-1} className={styles.stage} aria-label="Network graph">
            <div className={styles.toolbar}>
              {pair ? <div className={styles.choosers}>
                <NetworkSearch ranking={ranking} label="First company" value={hub} exclude={second} onOpen={() => setPlaying(false)}
                  onChoose={(node) => go({ node, second }, "plot")} />
                <span>+</span>
                <NetworkSearch ranking={ranking} label="Second company" value={second} exclude={hub} onOpen={() => setPlaying(false)}
                  onChoose={(node) => go({ node: hub, second: node }, "plot")} />
              </div> : <NetworkSearch key={selected?.id} ranking={ranking} label="Search firms and companies"
                onOpen={() => setPlaying(false)} onChoose={explore} />}
              <div className={styles.icons}>
                <button disabled={reduced} aria-label={drift && !reduced ? "Pause motion" : "Resume motion"}
                  title={reduced ? "Motion disabled by device settings" : drift ? "Pause motion" : "Resume motion"} onClick={() => setDrift(!drift)}>
                  {drift && !reduced ? <Pause size={16} /> : <Waves size={17} />}
                </button>
                <button aria-label="Copy link" title="Copy link" onClick={async () => {
                  try { await navigator.clipboard.writeText(new URL(canonical, location.origin).href); setCopy("Link copied"); }
                  catch { setCopy("Copy the URL from your address bar"); }
                }}>{copy === "Link copied" ? <Check size={17} /> : <Link2 size={18} />}</button>
                <button ref={expandButton} aria-label={expanded ? "Exit full screen" : "Full screen"}
                  title={expanded ? "Exit full screen" : "Full screen"} onClick={() => setExpanded(!expanded)}>
                  {expanded ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
                </button>
                {copy && <span role="status">{copy}</span>}
              </div>
            </div>
            <LobbyingDiagram {...panelProps} detail={detail} drift={!reduced && drift && !playing && !detail}
              onDetail={(node) => node === detail ? back() : go({ ...current, node: hub, detail: node }, "panel")} onExplore={explore} />
            <div className={styles.summary}>
              <span aria-live="polite" aria-atomic="true">
                <strong>{hub.shortName}{second && " + " + second.shortName}</strong> · {caption}
              </span>
              {!pair && <div className={styles.paging}>
                {!!shared && hub.kind === "firm" && view.sole.some((e) => !e.wasShared) &&
                  <button className={styles.textLink} aria-pressed={all} onClick={() => go({ node: hub, all: !all }, "plot")}>
                    {all ? "Focus on overlaps" : "Show all " + view.entries.length}
                  </button>}
                {view.pages > 1 && <>
                  <button aria-label="Previous connections" disabled={view.current === 1}
                    onClick={() => go({ node: hub, all, page: view.current - 1 }, "plot")}><ChevronLeft size={17} /></button>
                  <span>{view.start + 1}–{view.start + view.edges.length} of {view.visible.length}</span>
                  <button aria-label="Next connections" disabled={view.current === view.pages}
                    onClick={() => go({ node: hub, all, page: view.current + 1 }, "plot")}><ChevronRight size={17} /></button>
                </>}
              </div>}
            </div>
          </div>
          <aside ref={panel} tabIndex={-1} className={styles.panel} aria-label={showPanel ? "Connection details" : "Quarterly comparison"}>
            {showPanel ? <MapDetails key={detail?.id ?? hub.id} {...panelProps} detail={detail} back={back} />
              : <MapRanking {...panelProps} pairs={pairs} list={list} />}
          </aside>
        </div>
        <div className={styles.footer}>
          <p>{pair ? "A match requires the same outside firm reporting for both companies in the same quarter."
            : "A shared client has at least two outside firms reporting for it in the same quarter."}
            {" "}Overlap alone doesn’t establish coordination.</p>
          <div>
            {!expanded && <a href="#network-research">People &amp; issues ↓</a>}
            {[hub, ...(second ? [second] : [])].map((node) =>
              <Link key={node.id} href={profileUrl(node, periods[quarter]?.id ?? end, quarter < 0)}>{node.shortName} profile →</Link>)}
          </div>
        </div>
      </div>
      <NetworkChanges graph={graph} quarter={quarter} hub={hub} pair={pair} go={go} />
      <NetworkResearch data={data} research={research} quarter={quarter} firm={hub.kind === "firm" ? hub.slug : detail?.kind === "firm" ? detail.slug : undefined}
        companies={pair ? [hub.slug, pair.right.slug] : hub.kind === "company" ? [hub.slug] : detail?.kind === "company" ? [detail.slug] : []} />
      <Link className="mt-4 inline-block text-sm font-semibold text-primary hover:underline" href="/firms">Browse lobbying firms →</Link>
    </div>
  );
}

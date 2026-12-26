"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from "lucide-react";
import { FilterSelect } from "@/components/filter-select";
import { LobbyingDiagram } from "@/components/lobbying-diagram";
import { MapDetails, MapRanking } from "@/components/lobbying-map-panel";
import { mapView, networkFor, overviewNodes, pageSize, rankNetwork, type Entity } from "@/lib/lobbying-map-view";
import type { LobbyingMapData, MapPeriod } from "@/lib/lobbying-map-types";
import { withQuery } from "@/lib/query";
import styles from "./lobbying-map.module.css";

const motionQuery = "(prefers-reduced-motion: reduce)";
function subscribeMotion(callback: () => void) {
  const media = window.matchMedia(motionQuery);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

function mapUrl(period: string, quarter?: string, node?: Entity, page?: number) {
  return withQuery("/research/lobbying-map", {
    period, quarter, firm: node?.kind === "firm" ? node.slug : undefined,
    company: node?.kind === "company" ? node.slug : undefined, page: page || undefined,
  });
}

export function LobbyingMap({ data, windows }: { data: LobbyingMapData; windows: MapPeriod[] }) {
  const graph = useMemo(() => networkFor(data), [data]);
  const sample = useMemo(() => overviewNodes(graph), [graph]);
  const params = useSearchParams();
  const { periods } = data;
  const end = periods[3].id;
  const quarter = periods.findIndex((p) => p.id === params.get("quarter"));
  const current = periods[quarter]?.id;
  const selected = graph.nodes.get("firm:" + params.get("firm")) ?? graph.nodes.get("company:" + params.get("company"));
  const pages = selected ? Math.ceil(selected.links.length / pageSize) : 0;
  const page = Math.max(0, Math.min(pages, Math.trunc(Number(params.get("page"))) || 0));
  const ranking = useMemo(() => rankNetwork(graph, quarter), [graph, quarter]);
  const view = useMemo(() => mapView(graph, sample, selected, page), [graph, sample, selected, page]);
  const [playing, setPlaying] = useState(false);
  const [drift, setDrift] = useState(true);
  const [hovered, setHovered] = useState(false);
  const reduced = useSyncExternalStore(subscribeMotion, () => matchMedia(motionQuery).matches, () => true);
  const stage = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);

  function pick(time: number, play = false) {
    setPlaying(play && time < periods.length - 1);
    window.history.replaceState(null, "", mapUrl(end, periods[time]?.id, selected, page));
  }
  function select(node?: Entity, nextPage = 0) {
    setPlaying(false);
    window.history.replaceState(null, "", mapUrl(end, current, node, nextPage));
  }
  function explore(node?: Entity) {
    select(node);
    // A result can be several screens below the graph on a phone.
    if (stage.current && stage.current.getBoundingClientRect().top < 0) {
      stage.current.scrollIntoView({ block: "start" });
    }
    panel.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!playing) return;
    function stopOnHide() { if (document.hidden) setPlaying(false); }
    document.addEventListener("visibilitychange", stopOnHide);
    const timer = window.setTimeout(() => {
      const next = quarter + 1;
      if (next >= periods.length - 1) setPlaying(false);
      window.history.replaceState(null, "", mapUrl(end, periods[next]?.id, selected, page));
    }, 2200);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", stopOnHide);
    };
  }, [playing, end, periods, quarter, selected, page]);

  const { leaders, count } = ranking;
  const leader = leaders.length > 2 ? `${leaders.length} firms tie`
    : leaders.map((n) => n.shortName).join(" and ") + (leaders.length === 1 ? " leads" : " tie");
  const shown = view.edges.filter((link) => (!selected || selected.links.includes(link)) &&
    (view.focused ? ranking.reported(link) : ranking.shared(link))).length;
  const total = !selected ? ranking.links.length : view.focused ? selected.links.filter(ranking.reported).length : count(selected);
  const unit = !view.focused && selected ? (selected.kind === "firm" ? "shared client" : "firm") : "connection";
  const label = playing ? "Pause playback" : quarter === 3 ? "Replay quarters" : "Play quarters";
  const PlayIcon = playing ? Pause : quarter === 3 ? RotateCcw : Play;
  const panelProps = { graph, ranking, quarter, onSelect: explore };

  return (
    <div className={styles.root} onKeyDown={(e) => {
      if (e.key === "Escape") {
        setPlaying(false);
        if (selected) select();
      }
    }}>
      <div className={styles.heading}>
        <div>
          <h1 className="font-heading text-[clamp(1.75rem,8.5vw,2rem)] leading-[1.04] font-extrabold sm:text-[2.75rem]">Shared lobbying firms</h1>
          <p className="mt-3 max-w-[680px] leading-6 text-muted-foreground">
            Two firms share a tech client when both report work for it in the same quarter.
            Select a name to see the filings.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 lg:flex-col lg:items-end lg:gap-2">
          <span className="text-[13px] font-medium text-muted-foreground">Congress · Reports mentioning AI</span>
          <FilterSelect label="Four-quarter window" compact value={end} options={windows.map((win) => ({
            value: win.id, label: win.label, href: mapUrl(win.id, undefined, selected),
          }))} />
        </div>
      </div>
      {(!selected && (params.has("firm") || params.has("company"))) &&
        <p role="status" className="mb-4 text-sm">No qualifying reports for that selection in these quarters. Showing the overview.</p>}
      <div className={styles.workspace}>
        <div ref={stage} className={styles.stage}>
          <div className={styles.legend}>
            <span><i className={styles.firmKey} />Firm · shared clients</span>
            <span><i className={styles.companyKey} />Tech client</span>
            <label title={reduced ? "Motion disabled by your device settings" : "Movement pauses while you explore"}>
              <input type="checkbox" disabled={reduced} checked={drift && !reduced} onChange={(e) => setDrift(e.target.checked)} />
              Gentle drift
            </label>
          </div>
          <div onPointerEnter={(e) => { if (e.pointerType === "mouse") setHovered(true); }} onPointerLeave={() => setHovered(false)}>
            <LobbyingDiagram view={view} ranking={ranking} selected={selected}
              drift={!reduced && drift && !hovered && !playing}
              onSelect={(node) => select(node === selected ? undefined : node)} />
          </div>
          <div className={styles.insight}>
            <div aria-live="polite" aria-atomic="true">
              {selected ? <><strong>{selected.shortName}</strong> · {total ? `${shown} of ${total} ${unit}${total === 1 ? "" : "s"} shown` : "No overlap this period"}</>
                : leaders.length ? <><strong>{leader}</strong> · {count(leaders[0])} shared clients</> : "No shared clients this quarter"}
            </div>
            {!selected ? <span>{shown} of {total} connections shown</span>
              : <div className={styles.pageControls}>
                <button className={styles.jump} onClick={() => {
                  panel.current?.focus({ preventScroll: true });
                  panel.current?.scrollIntoView({ block: "start" });
                }}>View filings ↓</button>
                {!view.focused ? <button onClick={() => select(selected, 1)}>See all connections →</button>
                  : <>{pages > 1 && <>
                  <button aria-label="Previous connections" disabled={page <= 1} onClick={() => select(selected, page - 1)}><ChevronLeft size={17} /></button>
                  {page || 1} / {pages}
                  <button aria-label="Next connections" disabled={page === pages} onClick={() => select(selected, Math.max(page, 1) + 1)}><ChevronRight size={17} /></button>
                </>}
                <button onClick={() => select()}>Overview</button></>}
              </div>}
          </div>
          <div className={styles.timeline} role="group" aria-label="Reporting quarter">
            <button className={styles.play} aria-label={label} title={label}
              onClick={() => playing ? setPlaying(false) : pick(quarter < 0 || quarter === 3 ? 0 : quarter, true)}>
              <PlayIcon size={17} strokeWidth={2.4} fill={quarter === 3 ? "none" : "currentColor"} />
            </button>
            <button aria-pressed={quarter === -1} onClick={() => pick(-1)}>All<small>4 qtrs</small></button>
            {periods.map(({ id, label }, index) => (
              <button key={id} aria-label={label} aria-pressed={quarter === index} onClick={() => pick(index)}>
                {label.split(" ")[0]}<small>{label.split(" ")[1]}</small>
              </button>
            ))}
          </div>
          <p className={styles.caption}>
            {view.edges.some((link) => ranking.reported(link) && !ranking.shared(link)) && <span>Dashed lines show reports without same-quarter overlap. </span>}
            {ranking.clients.length} shared tech clients across {ranking.firms.length} lobbying firms.
            {" "}Shared clients alone don’t establish coordination.
          </p>
        </div>
        <aside className={styles.panel} tabIndex={-1} ref={panel} aria-label={selected ? "Connection details" : "Firm rankings"}>
          {selected ? <MapDetails key={selected.id + quarter} {...panelProps} node={selected} visible={view.edges} />
            : <MapRanking {...panelProps} onSearch={() => setPlaying(false)} />}
        </aside>
      </div>
      <Link className="mt-3 inline-block text-sm font-semibold text-primary hover:underline"
        href={withQuery("/firms", { period: current ?? end, window: current ? "quarter" : "trailing4", chamber: "congress", scope: "tech-company" })}>
        Browse lobbying firms →
      </Link>
    </div>
  );
}

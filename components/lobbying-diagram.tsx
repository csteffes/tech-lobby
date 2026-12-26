import { useEffect, useRef, useState, type CSSProperties } from "react";
import { CompanyLogo } from "@/components/company-logo";
import { times, type Comparison, type Entity, type Network, type Ranking, type View } from "@/lib/lobbying-map-view";
import styles from "./lobbying-map.module.css";

type Props = {
  graph: Network;
  hub: Entity;
  view: View;
  pair?: Comparison;
  quarter: number;
  ranking: Ranking;
  detail?: Entity;
  drift: boolean;
  onDetail: (node: Entity) => void;
  onExplore: (node: Entity) => void;
};

export function MapLogo({ node }: { node: Entity }) {
  return <CompanyLogo key={node.slug} name={node.shortName} slug={node.slug} size="md" />;
}

function label(node: Entity) {
  return node.slug === "sk-americas-sk-hynix" ? "SK hynix" : node.shortName;
}

function place(x: number, y: number, delay: number): CSSProperties {
  return { left: x + "%", top: y + "%", animationDelay: -delay * 1.37 + "s" };
}

function branch(x: number, y: number, x2: number, y2: number) {
  const bend = (x2 - x) * .48;
  return `M ${x} ${y} C ${x + bend} ${y} ${x2 - bend} ${y2} ${x2} ${y2}`;
}

function Wire({ d, onClick, active, muted, fresh, sole }: {
  d: string; onClick: () => void; active: boolean; muted: boolean; fresh: boolean; sole: boolean;
}) {
  return (
    <g className={styles.wire} data-active={active} data-muted={muted} data-sole={sole} data-fresh={fresh} onClick={onClick}>
      <path d={d} style={{ d: `path("${d}")` } as CSSProperties} />
      <path d={d} className={styles.hit} />
    </g>
  );
}

// HTML buttons preserve native focus and text sizing, with SVG paths beneath.
// Coordinates use the same relative anchors on resize and in expanded mode.
export function LobbyingDiagram({ graph, hub, view, pair, ranking, quarter, detail, drift, onDetail, onExplore }: Props) {
  const canvas = useRef<HTMLDivElement>(null);
  const [{ width, height }, setSize] = useState({ width: 720, height: 450 });
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) setSize({ width, height });
    });
    observer.observe(canvas.current!);
    return () => observer.disconnect();
  }, []);

  const small = width < 510;
  const cy = 47;
  const cx = width / 2;
  const middle = height * cy / 100;
  const common = pair?.at(quarter) ?? [];
  const count = pair ? common.length : view.edges.length;
  const leaves = view.edges.map((e, i) => {
    const dir = i % 2 ? 1 : -1;
    const rows = Math.floor((count + (dir === -1 ? 1 : 0)) / 2);
    const t = rows === 1 ? .5 : Math.floor(i / 2) / (rows - 1);
    const reach = small ? 22 + 6 * Math.sin(t * Math.PI) : 19 + 10 * Math.sin(t * Math.PI);
    const spread = Math.min(73, (rows - 1) * 36);
    const x = 50 + dir * reach;
    const y = cy + (t - .5) * spread;
    return { ...e, x, y, dir, px: width * x / 100, py: height * y / 100 };
  });
  const bridges = common.map((item, i) => ({
    ...item, y: cy + (i - (count - 1) / 2) * Math.min(40, 70 / Math.max(1, count - 1)),
  }));
  const fresh = (mask: number) => quarter > 0 && !(mask & (1 << (quarter - 1)));
  const isFirm = hub.kind === "firm";
  const movement = (i: number) => ({ animationDelay: -i * 1.37 + "s" });
  const mark = (node: Entity) => node.kind === "company" ? <MapLogo node={node} /> : ranking.count(node);
  const fitHeight = pair ? Math.max(385, count * 100 + 56) : Math.max(424, Math.ceil(count / 2) * 106 + 34);

  return (
    <>
      <div ref={canvas} role="group" aria-label="Lobbying connections" className={styles.canvas}
        data-drift={drift} data-pair={!!pair} style={{ "--plot-height": fitHeight + "px" } as CSSProperties}>
        <svg aria-hidden="true" className={styles.paths} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
          <ellipse cx={cx} cy={middle} rx={width * (pair ? .36 : .275)} ry={height * (pair ? .285 : .37)} />
          {!pair && <ellipse cx={cx} cy={middle} rx={width * .18} ry={height * .25} />}
          {!pair && leaves.map(({ node, shared, wasShared, dir, px, py, peers }, i) => (
            <g key={node.id} className={styles.float} style={movement(i)}>
              <Wire d={branch(cx, middle, px, py)} active={detail === node} muted={!!detail && node !== detail}
                sole={!shared} fresh={quarter > 0 && shared && !wasShared} onClick={() => onDetail(node)} />
              {peers.map((firm, j) => {
                const row = Math.floor(j / 7);
                const per = Math.min(7, peers.length - row * 7);
                const dy = per === 1 ? 0 : ((j % 7) / (per - 1) - .5) * Math.min(60, per * 16);
                const span = (small ? 25 : 34) + width * (small ? .055 : .072) - Math.abs(dy) * .18;
                const x = px + dir * Math.min(span + row * (small ? 10 : 16), Math.min(px, width - px) - 6);
                const y = py + dy + row * 4;
                return (
                  <g key={firm.id} className={styles.peer} onClick={() => onDetail(node)}>
                    <title>{firm.shortName + " · " + node.shortName}</title>
                    <path d={branch(px, py, x, y)} />
                    <circle cx={x} cy={y} r={small ? 3.6 : 4.5} />
                  </g>
                );
              })}
            </g>
          ))}
          {bridges.map(({ node, mask, y }, i) => (
            <g key={node.id} className={styles.float} style={movement(i)}>
              <Wire d={branch(width * .145, middle, cx, height * y / 100) + " " + branch(cx, height * y / 100, width * .855, middle)}
                active={detail === node} muted={!!detail && detail !== node} fresh={fresh(mask)}
                sole={false} onClick={() => onDetail(node)} />
            </g>
          ))}
        </svg>
        {!pair && !!count && (
          <button className={styles.hub} data-kind={hub.kind} data-node={hub.id} style={place(50, cy, 0)}
            title={hub.name} aria-label={`${hub.shortName}, view filings`} onClick={() => onDetail(hub)}>
            <span className={styles.disc}>{isFirm ? view.shared.length : mark(hub)}</span>
            <span className={styles.tag}>{label(hub)}</span>
          </button>
        )}
        {!pair && leaves.map(({ node, x, y, peers, shared }, i) => (
          <button type="button" className={`${styles.leaf} ${styles.float}`} key={node.id}
            data-kind={node.kind} data-sole={!shared} data-node={node.id} style={place(x, y, i)}
            aria-pressed={detail === node} title={[node.name, ...peers.map((f) => f.shortName)].join(" · ")}
            aria-label={`${node.shortName}, ${isFirm ? peers.length + (peers.length === 1 ? " other reporting firm" : " other reporting firms") : ranking.count(node) + (ranking.count(node) === 1 ? " shared client" : " shared clients")}. View filings`}
            onClick={() => onDetail(node)}>
            <span className={styles.disc}>{mark(node)}</span><span className={styles.tag}>{label(node)}</span>
          </button>
        ))}
        {pair && [pair.left, pair.right].map((node, i) => (
          <button className={styles.pairMark} key={node.id} style={place(i ? 85.5 : 14.5, cy, 0)}
            title={node.name} aria-label={`Explore ${node.shortName}`} onClick={() => onExplore(node)}>
            <span className={styles.disc}>{mark(node)}</span><span className={styles.tag}>{label(node)}</span>
          </button>
        ))}
        {bridges.map(({ node, mask, y }, i) => {
          const qs = times(mask);
          return (
            <button className={`${styles.bridge} ${styles.float}`} key={node.id} data-node={node.id} style={place(50, y, i)}
              title={node.name} aria-pressed={detail === node} data-new={fresh(mask)} onClick={() => onDetail(node)}>
              <span className={styles.via}>{node.shortName}</span>
              <span className={styles.tag}>{qs.length === 4 ? "All 4 quarters" : qs.length === 1
                ? graph.data.periods[qs[0]].label + " only" : qs.length + " of 4 quarters"}</span>
            </button>
          );
        })}
        {!count && <p className={styles.empty}>{pair ? "No firms in common" : `No qualifying reports for ${hub.shortName}`}
          <small>{quarter < 0 ? "Across these four quarters" : graph.data.periods[quarter].label}</small></p>}
      </div>
      <div className={styles.legend}>
        {pair ? <><span><i />Firm reporting for both</span>
          {common.some((item) => fresh(item.mask)) && <span><i className={styles.blueKey} />New overlap</span>}</>
          : <><span><i className={styles.blueKey} />Firm · shared clients</span>
            <span><i className={styles.whiteKey} />Tech client</span>
            {leaves.some((e) => e.peers.length > 0) && <span><i />Other firms per client</span>}
            {leaves.some((e) => !e.shared) && <span><i className={styles.dashKey} />No same-quarter overlap</span>}
          </>}
      </div>
    </>
  );
}

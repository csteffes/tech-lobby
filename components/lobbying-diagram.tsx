import { useEffect, useRef, useState, type CSSProperties } from "react";
import { CompanyLogo, OrganizationMark } from "@/components/company-logo";
import type { Entity, Ranking, mapView } from "@/lib/lobbying-map-view";
import styles from "./lobbying-map.module.css";

type View = ReturnType<typeof mapView>;
type Props = {
  view: View;
  ranking: Ranking;
  selected?: Entity;
  drift: boolean;
  onSelect: (node: Entity) => void;
};

// Percent anchors keep the web stable while the reporting quarter changes.
const wide = [[30,17],[66,16],[77,80],[43,78],[13,67],[88,59],
  [31,48],[49,34],[59,76],[9,27],[90,24],[69,49]];
const narrow = [[36,14],[64,14],[73,81],[22,67],[13,44],[87,56],
  [36,36],[54,53],[45,84],[12,21],[88,21],[72,35]];

function anchors(view: View, small: boolean) {
  if (!view.focused) return small ? narrow : wide;
  const count = view.nodes.length - 1;
  return [[50, 49], ...Array.from({ length: count }, (_, i) => {
    const angle = 2 * Math.PI * i / count - (count === 2 && !small ? 0 : Math.PI / 2);
    return [50 + (small ? 34 : 35) * Math.cos(angle), 49 + 34 * Math.sin(angle)];
  })];
}

// These directory icons refer to unrelated businesses with similar names.
const useInitials = new Set(["armada-systems", "wiz", "reflection-ai"]);
export function MapLogo({ node }: { node: Entity }) {
  return useInitials.has(node.slug)
    ? <OrganizationMark name={node.shortName[0]} />
    : <CompanyLogo slug={node.slug} name={node.name} />;
}

export function LobbyingDiagram({ view, ranking, selected, drift, onSelect }: Props) {
  const canvas = useRef<HTMLDivElement>(null);
  const phase = useRef(0);
  const [hover, setHover] = useState<Entity>();
  const [focus, setFocus] = useState<Entity>();
  const { nodes, edges, focused } = view;
  const active = selected ?? (hover && nodes.includes(hover) ? hover : focus && nodes.includes(focus) ? focus : undefined);
  const shown = (link: View["edges"][number]) => focused ? ranking.reported(link) : ranking.shared(link);
  const related = new Set(active?.links.filter(shown));

  useEffect(() => {
    const root = canvas.current!;
    const buttons = root.querySelectorAll("button");
    const marks = root.querySelectorAll<HTMLElement>("[data-mark]");
    const paths = root.querySelectorAll("path");
    const indices = new Map(nodes.map((node, i) => [node.id, i]));
    const endpoints = edges.map((l) => [indices.get("firm:" + l.firm)!, indices.get("company:" + l.company)!]);
    let frame = 0;
    let previous = 0;
    let visible = true;
    let width = 0;
    let height = 0;
    let centers: number[][];

    // Update only the geometry, without re-rendering the controls or reading layout per frame.
    function draw(now: number) {
      const moving = drift && visible && !active && !document.hidden;
      if (moving && previous) phase.current += Math.min(now - previous, 50) / 1200;
      previous = now;
      const amplitude = width < 520 ? 2 : 4.5;
      const coords = centers.map(([x, y], i) => {
        const dx = amplitude * Math.cos(phase.current + i * 2.4);
        const dy = amplitude * Math.sin(phase.current * 1.24 + i * 2.9);
        // Drift inside a fixed hit target so keyboard and pointer targets never move.
        marks[i].style.transform = `translate(${dx}px,${dy}px)`;
        return [x + dx, y + dy];
      });
      endpoints.forEach(([a, b], i) => {
        const [x, y] = coords[a], [u, v] = coords[b];
        const bend = (a === 1 || a === 3 ? 1 : -1) * (focused ? 0.04 : 0.08);
        paths[i].setAttribute("d", `M${x} ${y} Q${(x+u)/2+(v-y)*bend} ${(y+v)/2-(u-x)*bend} ${u} ${v}`);
      });
      root.dataset.ready = "true";
      if (moving) frame = requestAnimationFrame(draw);
    }
    function update() {
      cancelAnimationFrame(frame);
      width = root.clientWidth;
      height = root.clientHeight;
      const base = anchors(view, width < 520);
      centers = Array.from(buttons, (button, i) => {
        const [x, y] = base[i];
        button.style.left = x + "%";
        button.style.top = y + "%";
        return [width * x / 100, height * y / 100];
      });
      previous = 0;
      draw(performance.now());
    }
    const resize = new ResizeObserver(update);
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); });
    resize.observe(root);
    observer.observe(root);
    document.addEventListener("visibilitychange", update);
    update();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      resize.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, [active, drift, edges, focused, nodes, view]);

  return (
    <div className={styles.diagram} ref={canvas} role="group" aria-label="Lobbying connections">
      <svg aria-hidden className={styles.lines}>
        {edges.map((link) => (
          <path key={link.firm + "/" + link.company} data-active={shown(link)}
            data-muted={!!active && !related.has(link)} data-emphasis={related.has(link)}
            data-solo={!ranking.shared(link)} />
        ))}
      </svg>
      {nodes.map((node, i) => {
        const firm = node.kind === "firm";
        const value = ranking.count(node);
        const leading = ranking.leaders.includes(node);
        const inactive = !node.links.some(shown);
        const above = !focused ? [0, 1, 9, 10].includes(i) : i > 0 && anchors(view, true)[i][1] < 36;
        return (
          <button type="button" key={node.id} title={node.name}
            aria-label={`${node.shortName}, ${value} ${firm ? "shared clients" : "firms with overlap"}${leading ? ", leading firm" : ""}`}
            aria-pressed={node === selected}
            data-leading={leading} data-above={above} data-firm={firm}
            data-muted={!!active && active !== node && !node.links.some((link) => related.has(link))}
            data-inactive={inactive && node !== selected} data-focused={focused}
            className={styles.node} style={{ "--count": Math.min(value, 12) } as CSSProperties}
            onPointerEnter={(e) => { if (e.pointerType === "mouse") setHover(node); }}
            onPointerLeave={() => setHover(undefined)}
            onFocus={() => setFocus(node)} onBlur={() => setFocus(undefined)}
            onClick={() => { setHover(undefined); onSelect(node); }}>
            <span data-mark="">
              <span className={styles.badge}>{firm ? value : <MapLogo node={node} />}</span>
              <span className={styles.label}>{node.shortName}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

import Link from "next/link";
import { ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import { formatDateShort } from "@/lib/format";
import { alphabetical, maskFor, presence, profileUrl, times, type Comparison, type Entity, type Network, type Ranking, type View } from "@/lib/lobbying-map-view";
import type { MapLink } from "@/lib/lobbying-map-types";
import { MapLogo } from "./lobbying-diagram";
import styles from "./lobbying-map.module.css";

export type Selection = {
  node?: Entity; second?: Entity; detail?: Entity; quarter?: number;
  all?: boolean; page?: number; list?: number;
};
export type Navigate = (selection: Selection, focus?: "panel" | "plot" | "back") => void;
type PanelProps = {
  graph: Network; hub: Entity; pair?: Comparison; quarter: number; ranking: Ranking;
  view: View; go: Navigate;
};

export function plural(n: number, noun: string) {
  return n + " " + noun + (n === 1 ? "" : "s");
}

function FirmStory({ graph, hub, quarter, ranking, view, go }: PanelProps) {
  const n = ranking.count(hub);
  const leaders = ranking.leaders;
  const countBefore = (node: Entity) => node.links.filter((l) => l.shared & maskFor(quarter - 1)).length;
  const leading = leaders.includes(hub);
  let title = leading && leaders.length === 1 ? `${hub.shortName} leads with ${n}`
    : leading ? `${leaders.length} firms tied at ${n}` : `${hub.shortName} · ${plural(n, "shared client")}`;
  let text = `${n} of ${view.entries.length} clients had another firm reporting in the same quarter.`;
  let firm = hub;
  let target = [...view.entries].sort((a, b) => b.peers.length - a.peers.length)[0]?.node;
  const former = quarter > 0 && leading && leaders.length === 1 && n === countBefore(hub)
    ? [...graph.nodes.values()].find((e) => e.kind === "firm" && countBefore(e) === n && ranking.count(e) === n - 1 &&
      e.links.some((l) => (l.shared & maskFor(quarter - 1)) && !ranking.shared(l) && ranking.reported(l)))
    : undefined;
  const sole = view.sole.find((entry) => entry.wasShared);
  const addition = view.shared.find((entry) => !entry.wasShared);
  if (former) {
    const link = former.links.find((l) => (l.shared & maskFor(quarter - 1)) && !ranking.shared(l) && ranking.reported(l))!;
    firm = former;
    target = graph.other(former, link);
    title = `Why ${hub.shortName} leads`;
    const previous = target.links.filter((l) => presence(l) & maskFor(quarter - 1)).length;
    text = `${hub.shortName} held at ${n}. ${firm.shortName} fell to ${n - 1} as ${target.shortName} went from ${previous} reporting firms to one.`;
  } else if (sole) {
    target = sole.node;
    text = `${hub.shortName} still reported for ${target.shortName}. No second firm reported this quarter, so the client no longer counts as shared.`;
  } else if (quarter > 0 && addition) {
    target = addition.node;
    text = `${target.shortName} joined ${hub.shortName}’s shared clients this quarter. ${addition.peers[0].shortName} also reported for ${target.shortName}.`;
  } else if (view.entries.length === 0) {
    text = "No matching reports for this firm in this quarter. Choose Last 4 quarters to see its filing history.";
  } else if (quarter === -1) {
    const recurring = view.shared.filter((e) => times(e.link.shared).length === 4);
    if (recurring.length) {
      target = recurring[0].node;
      text = `${recurring.length} of ${hub.shortName}’s ${n} shared clients had overlap in every quarter, including ${target.shortName}.`;
    }
  } else if (n) {
    const others = target.links.filter(ranking.reported).length - 1;
    text = `${target.shortName} was one of ${hub.shortName}’s ${n} shared clients. ${plural(others, "other firm")} also reported for ${target.shortName}.`;
  }
  return (
    <div className={styles.story}>
      <h3>{title}</h3><p>{text}</p>
      {target && <button onClick={() => go({ node: firm, detail: target }, "panel")}>Trace {target.shortName} →</button>}
    </div>
  );
}

function PairStory({ graph, pair, quarter, ranking, go }: PanelProps & { pair: Comparison }) {
  const { left, right, at, common } = pair;
  const both = at(quarter);
  const newFirm = quarter > 0 && both.find(({ mask }) => !(mask & maskFor(quarter - 1)));
  const missing = quarter > 0 && at(quarter - 1).find(({ mask }) => !(mask & maskFor(quarter)));
  const summary = (node: Entity) => `${node.shortName} had ${plural(node.links.filter(ranking.reported).length, "reporting firm")}`;
  return (
    <div className={styles.story}>
      <h3>{graph.data.periods[quarter]?.label ?? "Last 4 quarters"} · {plural(both.length, "firm")} in common</h3>
      <p>{summary(left)}. {summary(right)}.{" "}
        {newFirm ? `${newFirm.node.shortName} reported for both this quarter after no overlap last quarter.`
          : missing ? `${missing.node.shortName} reported for both last quarter, with no matching pair this quarter.`
          : both.length ? `${both.map((e) => e.node.shortName).join(" and ")} reported for both.`
          : "A match requires the same firm in the same quarter."}</p>
      {both.length > 0 ? <button onClick={() => go({ node: left, second: right, detail: newFirm ? newFirm.node : both[0].node }, "panel")}>
        See paired filings →
      </button> : !!common.length && <button onClick={() => go({ node: left, second: right, quarter: -1 }, "plot")}>See matching quarters →</button>}
    </div>
  );
}

export function MapRanking(props: PanelProps & { pairs: Comparison[]; list: number }) {
  const { graph, hub, quarter, ranking, pair, pairs, list, go } = props;
  const { periods } = graph.data;
  const start = Math.max(0, Math.min(Math.ceil(ranking.firms.length / 5) - 1, list)) * 5;
  const firms = ranking.firms.slice(start, start + 5);
  if (!firms.includes(hub)) firms.push(hub);
  const examples = pairs.slice();
  const matchesPair = (e: Comparison) => pair && [pair.left, pair.right].every((n) => n === e.left || n === e.right);
  if (pair && !examples.some(matchesPair)) examples.push(pair);
  const matrix = pair ? examples.map((e) => ({
    key: e.left.id + e.right.id, name: e.left.shortName + " + " + e.right.shortName,
    current: matchesPair(e), values: periods.map((_, i) => e.at(i).length), total: e.common.length,
    select: () => go({ node: e.left, second: e.right }),
  })) : firms.map((firm) => ({
    key: firm.id, name: firm.shortName, current: firm === hub,
    values: periods.map((_, i) => firm.links.filter((l) => l.shared & maskFor(i)).length),
    total: firm.links.filter((l) => l.shared).length,
    select: () => go({ node: firm, list }),
  }));
  return (
    <div className={styles.split}>
      <div>
        <h2>{pair ? "Firms in common" : "Shared tech clients"}</h2>
        <div className={styles.matrix} data-total={quarter === -1}>
          <div><span>{pair ? "Selected pairs" : "Leading firms"}</span>
            {periods.map((p, q) => <span key={p.id} data-active={q === quarter} title={p.label}>{p.label.split(" ")[0]}</span>)}
            {quarter === -1 && <span data-active>All</span>}
          </div>
          {matrix.map((row) => (
            <button key={row.key} aria-pressed={row.current} onClick={row.select}>
              <span>{row.name}</span>
              {row.values.map((n, i) => <span key={i} data-active={quarter === i}>
                <span className="sr-only">{periods[i].label} </span>{n}
              </span>)}
              {quarter === -1 && <span data-active><span className="sr-only">All quarters </span>{row.total}</span>}
            </button>
          ))}
        </div>
        {!pair && ranking.firms.length > 5 && <div className={styles.paging}>
          <span>{start + 1}–{Math.min(start + 5, ranking.firms.length)} of {ranking.firms.length} firms</span>
          <button aria-label="Previous firms" disabled={!start} onClick={() => go({ node: hub, list: start / 5 - 1 })}><ChevronLeft size={17} /></button>
          <button aria-label="Next firms" disabled={start + 5 >= ranking.firms.length} onClick={() => go({ node: hub, list: start / 5 + 1 })}><ChevronRight size={17} /></button>
        </div>}
      </div>
      {pair ? <PairStory {...props} pair={pair} /> : <FirmStory {...props} />}
    </div>
  );
}

export function MapDetails({ graph, hub, pair, quarter, ranking, detail, go, back }: PanelProps & {
  detail?: Entity; back: () => void;
}) {
  const { periods } = graph.data;
  const node = detail ?? hub;
  const company = node.kind === "company" ? node : hub.kind === "company" && !pair ? hub : undefined;
  const period = periods[quarter] ?? periods[3];
  const match = pair?.common.find((e) => e.node === node);
  const anchor = pair ? node : company ?? node;
  const primary = node === hub ? undefined : node.kind === "firm" ? node : hub;
  const all = match?.links ?? anchor.links;
  const active = all.filter(ranking.reported).sort((a, b) => {
    const x = graph.other(anchor, a), y = graph.other(anchor, b);
    return Number(y === primary) - Number(x === primary) || Number(ranking.shared(b)) - Number(ranking.shared(a)) || alphabetical(x, y);
  });
  const history = all.filter((l) => !ranking.reported(l));
  const previous = quarter > 0 ? history.filter((l) => presence(l) & maskFor(quarter - 1)) : [];
  const focus = detail && node !== hub && !pair ? node : undefined;
  function reports(link: MapLink, mask: number) {
    const other = graph.other(anchor, link);
    const filings = link.reports.filter((r) => mask & maskFor(r.quarter));
    if (!filings.length) return null;
    return (
      <div key={other.id} className={styles.record} data-primary={other === primary}>
        <button title={other.name} onClick={() => go({ node: other }, "plot")}>
          {other.kind === "company" && <MapLogo node={other} />}{other.shortName} →
        </button>
        {other.kind === "firm" && <small>{other.name}</small>}
        {filings.map((r) => <a key={r.url} href={r.url} target="_blank" rel="noreferrer">
          <span><strong>{periods[r.quarter].label} · LD-2</strong> <ArrowUpRight size={14} />
            {r.posted && <small>Filed {formatDateShort(r.posted)}</small>}</span>
          <small>{r.client}</small>
        </a>)}
      </div>
    );
  }
  const overlap = match ? match.mask & maskFor(quarter) : 0;
  return (
    <div className={styles.details}>
      <div className={styles.back}>
        <button onClick={back} data-back>← {pair ? "Compare companies" : hub.kind === "company" && detail ? "All filings" : "Leading firms"}</button>
        <Link href={profileUrl(node, period.id, quarter < 0)}>{node.kind === "company" ? "Company" : "Firm"} profile →</Link>
      </div>
      <h2>{node.kind === "company" && <MapLogo node={node} />}{node.shortName}</h2>
      {node.shortName !== node.name && <small>{node.name}</small>}
      <p>{quarter < 0 ? "Last 4 quarters" : period.label} · {pair ? plural(times(overlap).length, "matching quarter")
        : plural(active.length, company ? "reporting firm" : "client")}</p>
      {focus && <button className={styles.textLink} onClick={() => go({ node: focus }, "plot")}>Explore {focus.shortName} →</button>}
      {!pair && company && active.length === 1 && <p className={styles.note}>Only {graph.other(company, active[0]).shortName} reported for {company.shortName}.
        {previous.length > 0 && ` No matching report this quarter from ${previous.map((l) => graph.other(company, l).shortName).join(", ")}.`}</p>}
      {!active.length && <p className={styles.note}>No matching filings in this quarter. Earlier or later reports may still be available.</p>}
      {pair ? times(overlap).reverse().map((q) => <section key={q}>
        <h3>{periods[q].label} · Both clients</h3>
        {all.map((link) => reports(link, maskFor(q)))}
      </section>) : active.map((link) => reports(link, maskFor(quarter)))}
      {all.some((l) => presence(l) & ~(pair ? overlap : maskFor(quarter))) &&
        <details><summary>Other {pair ? "filings" : "quarters"}</summary>
          {pair && <p>These reports are outside the paired results above.</p>}
          {all.map((link) => reports(link, ~(pair ? overlap : maskFor(quarter))))}
        </details>}
    </div>
  );
}

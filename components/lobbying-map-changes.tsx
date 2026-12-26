import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { alphabetical, networkChanges, type Entity, type Network, type Comparison } from "@/lib/lobbying-map-view";
import type { MapLink } from "@/lib/lobbying-map-types";
import { plural, type Navigate } from "./lobbying-map-panel";
import styles from "./lobbying-map.module.css";

export function NetworkChanges({ graph, quarter, go, hub, pair }: {
  graph: Network; quarter: number; go: Navigate; hub: Entity; pair?: Comparison;
}) {
  const [open, setOpen] = useState("");
  const q = quarter < 0 ? 3 : quarter === 0 ? 1 : quarter;
  const { before, now, gained, lost, joined, departed, added, dropped } = useMemo(() => networkChanges(graph, q), [graph, q]);
  const { periods } = graph.data;
  const clients = [...graph.nodes.values()].filter((n) => n.kind === "company");
  const firmsFor = (node: Entity, entering: boolean) => node.links
    .filter((l) => entering ? now.reported(l) && !before.reported(l) : before.reported(l) && !now.reported(l))
    .map((l) => graph.other(node, l)).sort(alphabetical);
  const featured = clients.filter((e) => firmsFor(e, true).length && firmsFor(e, false).length)
    .sort((a, b) => now.count(b) - now.count(a) || alphabetical(a, b))[0];
  const group = pair ? "firms in common" : hub.kind === "firm" ? "shared clients" : "reporting firms";
  const roster = (previous: boolean) => {
    if (pair) return pair.at(previous ? q - 1 : q).map((item) => item.node);
    const rank = previous ? before : now;
    return hub.links.filter(hub.kind === "firm" ? rank.shared : rank.reported).map((l) => graph.other(hub, l));
  };
  const from = roster(true), to = roster(false);
  function changeRow(entering: boolean) {
    const rows = (entering ? to : from).filter((node) => !(entering ? from : to).includes(node)).sort(alphabetical);
    return (
      <div>
        <h3>{entering ? "Added" : "Dropped out"} · {rows.length}</h3>
        {rows.map((node) => {
          const link = !pair && hub.links.find((l) => graph.other(hub, l) === node);
          const sole = link && !entering && now.reported(link);
          const when = entering || sole ? q : q - 1;
          return <button key={node.id} onClick={() => go({ node: hub, second: pair?.right, detail: node, quarter: when }, "panel")}>
            {node.shortName}<small>{sole ? "Still reporting, now sole" : periods[when].label + " filings"}</small>
          </button>;
        })}
      </div>
    );
  }
  const measures = [
    { title: "Shared clients", from: before.clients.length, to: now.clients.length, plus: added, minus: dropped },
    { title: "Firms with shared clients", from: before.firms.length, to: now.firms.length, plus: joined, minus: departed },
    { title: "Firm–client connections", from: before.links.length, to: now.links.length, plus: gained, minus: lost },
  ];
  const measure = measures.find((m) => m.title === open);

  function entries(rows: (Entity | MapLink)[], entering: boolean) {
    return (
      <div>
        <h3>{entering ? "Newly shared" : "No longer shared"} · {rows.length}</h3>
        {rows.map((item) => {
          const when = entering ? q : q - 1;
          if ("id" in item) {
            const still = item.links.filter(now.reported).length;
            return (
              <button key={item.id} onClick={() => go({ node: item, quarter: !entering && still ? q : when }, "plot")}>
                {item.shortName}
                <small>{item.kind === "company" ? plural(still, "reporting firm") : plural(still, "reported client")} in {periods[q].label}</small>
              </button>
            );
          }
          const node = graph.nodes.get("firm:" + item.firm)!;
          const detail = graph.other(node, item);
          const sole = !entering && now.reported(item);
          return (
            <button key={item.firm + "/" + item.company} onClick={() => go({ node, detail, quarter: sole ? q : when }, "panel")}>
              {node.shortName} · {detail.shortName}
              <small>{sole ? "Still reporting, now sole" : periods[when].label + " filings"}</small>
            </button>
          );
        })}
      </div>
    );
  }
  return (
    <section className={styles.changes}>
      <div className={styles.changeTitle}>
        <h2>What changed</h2>
        <span>Full network · {periods[q - 1].label} → {periods[q].label}</span>
      </div>
      <div className={styles.stats}>
        {measures.map((m) => <button key={m.title} aria-expanded={open === m.title} onClick={() => setOpen(open === m.title ? "" : m.title)}>
          <span>{m.title}</span>
          <strong>{m.from} <span>→</span> {m.to}</strong>
          <small>{m.plus.length} added · {m.minus.length} dropped out</small>
          <ChevronDown size={16} />
        </button>)}
      </div>
      {measure && <div className={styles.changesList}>
        {entries(measure.plus, true)}
        {entries(measure.minus, false)}
      </div>}
      <details className={styles.roster} key={hub.id + pair?.right.id + q}>
        <summary>{hub.shortName}{pair && " + " + pair.right.shortName} · {group} · {from.length} → {to.length}</summary>
        {to.length === from.length && from.every((e) => to.includes(e))
          ? <p>The same {group} appear in both quarters.</p>
          : <div className={styles.changesList}>{changeRow(true)}{changeRow(false)}</div>}
      </details>
      {featured && featured !== hub && !pair && <p>
        <button onClick={() => go({ node: featured, quarter: q }, "plot")}>{featured.shortName} →</button>{" "}
        Reporting firms went from {featured.links.filter(before.reported).length} to {featured.links.filter(now.reported).length}.{" "}
        {firmsFor(featured, true).map((n) => n.shortName).join(" and ")} appeared in {periods[q].label} after no matching report
        the prior quarter. {firmsFor(featured, false).map((n) => n.shortName).join(" and ")} had no matching report in {periods[q].label}.
      </p>}
    </section>
  );
}

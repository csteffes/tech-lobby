import { useId, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import { alphabetical, companySuggestions, type Entity, type Ranking } from "@/lib/lobbying-map-view";
import { MapLogo } from "./lobbying-diagram";
import styles from "./lobbying-map.module.css";

function normalize(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function NetworkSearch({ ranking, value, exclude, label, onChoose, onOpen }: {
  ranking: Ranking;
  value?: Entity;
  exclude?: Entity;
  label: string;
  onChoose: (entity: Entity) => void;
  onOpen: () => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const key = normalize(query);
  const matches = ranking.ordered.filter((node) =>
    (!value || (node.kind === "company" && node !== exclude)) &&
    (!key || [node.name, node.slug, node.shortName, ...node.links.flatMap((link) =>
      node.kind === "firm" ? [] : link.reports.map((r) => r.client))].some((s) => normalize(s).includes(key))));
  if (!key) matches.sort((a, b) => companySuggestions(a, b) || (value ? alphabetical(a, b) : 0));
  else matches.sort((a, b) =>
    Number(normalize(b.shortName).startsWith(key)) - Number(normalize(a.shortName).startsWith(key)) || alphabetical(a, b));
  const active = Math.min(index, Math.max(0, matches.length - 1));
  function choose(node: Entity) {
    setOpen(false);
    if (value) setQuery("");
    input.current?.blur();
    onChoose(node);
  }
  return (
    <div className={styles.search}
      onClick={(event) => {
        if (!(event.target as HTMLElement).closest("button, input")) {
          input.current?.focus();
          setOpen(true);
        }
      }}
      onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }} onKeyDown={(e) => {
      if (e.key === "Escape" && open) {
        e.stopPropagation();
        setOpen(false);
      }
    }}>
      {value ? <MapLogo node={value} /> : <Search size={17} />}
      <input aria-label={label} ref={input} role="combobox" aria-expanded={open} aria-controls={id}
        aria-autocomplete="list" autoComplete="off" aria-activedescendant={open && matches.length ? id + "-" + active : undefined}
        placeholder={value?.shortName ?? "Find a firm or company"} value={value && !open ? value.shortName : query}
        onFocus={() => { setOpen(true); onOpen(); }}
        onClick={() => setOpen(true)}
        onChange={(event) => { setOpen(true); setIndex(0); setQuery(event.target.value); }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && open && matches[active]) {
            event.preventDefault();
            choose(matches[active]);
          }
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
          event.preventDefault();
          setOpen(true);
          const next = Math.max(0, Math.min(matches.length - 1, active + (event.key === "ArrowUp" ? -1 : 1)));
          setIndex(next);
          requestAnimationFrame(() => document.getElementById(id + "-" + next)?.scrollIntoView({ block: "nearest" }));
        }} />
      {!value && query ? <button aria-label="Clear search" onClick={() => {
        setQuery(""); setIndex(0); input.current?.focus();
      }}><X size={16} /></button> : value && <ChevronDown size={14} />}
      <div id={id} role="listbox" aria-label={label} hidden={!open} className={styles.options}>
        {open && matches.map((node, i) => (
          <button type="button" key={node.id} role="option" id={id + "-" + i} aria-selected={i === active}
            tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(node)}>
            {node.kind === "company" ? <MapLogo node={node} /> : <i />}
            <span>{node.shortName}<small>{node.name !== node.shortName ? node.name : node.kind === "firm" ? "Lobbying firm" : "Tech client"}</small></span>
          </button>
        ))}
        {!matches.length && <div className="p-4 text-sm">No matches in these four quarters.</div>}
      </div>
    </div>
  );
}

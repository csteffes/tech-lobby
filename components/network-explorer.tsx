"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { formatDateShort } from "@/lib/format";
import { Pill } from "@/components/ui-bits";
import { Sources } from "@/components/sources";

export type NetNode = { slug: string; name: string; href: string | null };
export type NetEdge = {
  from: string;
  to: string;
  kind: string;
  kindLabel: string;
  amount: string | null;
  date: string | null;
  summary: string;
  confidence: string;
  sources: { url: string; title: string; publisher?: string; date?: string | null }[];
};
export type NetDisagreement = { entity: string; organization: string; summary: string; sources: NetEdge["sources"] };

export function NetworkExplorer({
  nodes,
  edges,
  disagreements,
  initial,
}: {
  nodes: NetNode[];
  edges: NetEdge[];
  disagreements: NetDisagreement[];
  initial: string;
}) {
  const [focus, setFocus] = useState(initial);
  const [trail, setTrail] = useState<string[]>([initial]);
  const [query, setQuery] = useState("");
  const names = useMemo(() => new Map(nodes.map((n) => [n.slug, n])), [nodes]);
  const name = (slug: string) => names.get(slug)?.name ?? slug;

  const linked = edges.filter((e) => e.from === focus || e.to === focus);
  const kinds = [...new Set(linked.map((e) => e.kindLabel))];
  const clashes = disagreements.filter((d) => d.entity === focus || d.organization === focus);

  const matches = query.trim()
    ? nodes.filter((n) => n.name.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 8)
    : [];

  const go = (slug: string) => {
    setFocus(slug);
    setTrail((t) => [...t.filter((s) => s !== slug), slug].slice(-6));
    setQuery("");
  };

  const node = names.get(focus);

  return (
    <div className="space-y-4">
      <div className="relative max-w-md">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find a company, funder, association or committee"
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
          aria-label="Find an organization"
        />
        {matches.length > 0 ? (
          <ul className="absolute z-10 mt-1 w-full rounded-md border bg-background shadow-sm">
            {matches.map((m) => (
              <li key={m.slug}>
                <button type="button" onClick={() => go(m.slug)} className="block w-full px-3 py-1.5 text-left text-sm hover:bg-muted">
                  {m.name}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <p className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
        Path:
        {trail.map((slug, i) => (
          <span key={slug} className="flex items-center gap-1">
            {i > 0 ? <span aria-hidden>→</span> : null}
            <button type="button" onClick={() => setFocus(slug)} className={slug === focus ? "font-semibold text-foreground" : "underline-offset-2 hover:underline"}>
              {name(slug)}
            </button>
          </span>
        ))}
      </p>

      <div className="rounded-xl border p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-heading text-2xl font-extrabold">{name(focus)}</h2>
          {node?.href ? (
            <Link href={node.href} className="text-sm underline-offset-2 hover:underline">
              Open profile
            </Link>
          ) : null}
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {linked.length} documented {linked.length === 1 ? "relationship" : "relationships"}
          {kinds.length ? `: ${kinds.join(", ").toLowerCase()}` : ""}.
        </p>
      </div>

      {clashes.length > 0 ? (
        <div className="space-y-2 rounded-lg border border-border p-4">
          <h3 className="text-sm font-semibold">Documented disagreement with a linked organization</h3>
          {clashes.map((d, i) => (
            <div key={i} className="space-y-1">
              <p className="text-sm">
                {name(d.entity)} and {name(d.organization)}: {d.summary}
              </p>
              <Sources sources={d.sources} />
            </div>
          ))}
        </div>
      ) : null}

      <ul className="divide-y rounded-xl border">
        {linked.map((edge, i) => {
          const other = edge.from === focus ? edge.to : edge.from;
          const outbound = edge.from === focus;
          return (
            <li key={i} className="space-y-1.5 px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <Pill tone={edge.kind === "funding" || edge.kind === "campaign-spending" ? "info" : "neutral"}>{edge.kindLabel}</Pill>
                <span className="text-xs text-muted-foreground">{outbound ? "to" : "from"}</span>
                <button type="button" onClick={() => go(other)} className="text-sm font-semibold underline-offset-2 hover:underline">
                  {name(other)}
                </button>
                {edge.amount ? <span className="text-sm tabular-nums">{edge.amount}</span> : null}
                {edge.date ? <span className="text-xs text-muted-foreground">{formatDateShort(edge.date)}</span> : null}
              </div>
              <p className="text-sm leading-6 text-muted-foreground">{edge.summary}</p>
              <Sources sources={edge.sources} />
            </li>
          );
        })}
        {linked.length === 0 ? <li className="px-4 py-6 text-sm text-muted-foreground">No documented relationships for this organization yet.</li> : null}
      </ul>
    </div>
  );
}

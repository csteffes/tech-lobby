"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { CompanyShortcuts } from "@/components/company-priority";
import type { DirectoryParams } from "@/lib/directory";
import { withQuery } from "@/lib/query";
import type { SearchGroup } from "@/lib/search";

type Results = { query: string; groups: SearchGroup[]; failed?: boolean };

export function GlobalSearch({ id, filters, onClose }: { id: string; filters: DirectoryParams; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Results>();
  const [active, setActive] = useState(-1);
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const needle = query.trim();

  useEffect(() => {
    input.current?.focus();
  }, []);

  useEffect(() => {
    if (!needle) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/search?q=" + encodeURIComponent(needle), { signal });
        if (!response.ok) throw new Error("Search failed");
        const data: { groups: SearchGroup[] } = await response.json();
        if (!signal.aborted) setResults({ query: needle, groups: data.groups });
      } catch {
        if (!signal.aborted) setResults({ query: needle, groups: [], failed: true });
      }
    }, 120);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [needle]);

  const current = results?.query === needle ? results : undefined;
  const hits = current?.groups.flatMap((group) => group.hits) ?? [];
  const selected = hits[active];

  useEffect(() => {
    if (active < 0) return;
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <div
      id={id}
      role="search"
      className="absolute inset-x-0 top-full flex max-h-[calc(100dvh-60px)] flex-col border-y bg-background px-4 py-3 shadow-sm sm:px-6"
    >
      <Input
        ref={input}
        role="combobox"
        autoComplete="off"
        inputMode="search"
        aria-label="Search organizations, nonprofits, firms, lawmakers, bills, policy issues and insights"
        placeholder="Search companies, bills, people…"
        aria-controls={needle ? listId : undefined}
        aria-expanded={Boolean(needle)}
        aria-autocomplete="list"
        aria-activedescendant={selected ? listId + "-" + active : undefined}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(-1);
          if (list.current) list.current.scrollTop = 0;
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || !hits.length) return;
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const next = event.key === "ArrowDown" ? active + 1 : active < 0 ? hits.length - 1 : active - 1;
            setActive((next + hits.length) % hits.length);
          } else if (event.key === "Enter") {
            event.preventDefault();
            list.current?.querySelectorAll<HTMLAnchorElement>("a")[Math.max(0, active)]?.click();
          }
        }}
        className="h-11 shrink-0 text-base md:text-base"
      />
      {!needle && (
        <div className="pt-3">
          <CompanyShortcuts filters={filters} onClose={onClose} />
        </div>
      )}
      {needle && (
        <>
          <p role="status" className={hits.length ? "sr-only" : "pt-3 text-sm text-muted-foreground"}>
            {!current ? "Searching…" : current.failed ? "Search is unavailable. Please try again."
              : !hits.length ? "No matches." : `${hits.length} results. Use the arrow keys and Enter to open a result.`}
          </p>
          <div
            id={listId}
            role="listbox"
            ref={list}
            aria-label="Search results"
            aria-busy={!current}
            className="max-h-[60dvh] overflow-y-auto overscroll-contain divide-y"
          >
            {current?.groups.map((group) => (
              <div key={group.type} role="group" aria-label={group.label} className="py-2">
                <p aria-hidden="true" className="px-2 py-1 text-xs font-medium text-muted-foreground">{group.label}</p>
                {group.hits.map((hit) => {
                  const index = hits.indexOf(hit);
                  return (
                    <Link
                      id={listId + "-" + index}
                      key={hit.id}
                      role="option"
                      aria-selected={index === active}
                      href={hit.type === "organization" || hit.type === "firm"
                        ? withQuery(hit.href, filters)
                        : hit.href}
                      tabIndex={-1}
                      prefetch={false}
                      onClick={onClose}
                      className="block rounded-md p-2 text-sm [overflow-wrap:anywhere] hover:bg-muted aria-selected:bg-muted"
                    >
                      <span className="block font-medium">{hit.title}</span>
                      <span className="block text-xs text-muted-foreground">{hit.subtitle}</span>
                    </Link>
                  );
                })}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

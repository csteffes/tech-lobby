"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";

type Hit = { type: string; id: string; title: string; subtitle: string; href: string };
type Group = { type: string; label: string; hits: Hit[] };

export function GlobalSearch() {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [groups, setGroups] = useState<Group[]>([]);
  const boxRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    const needle = query.trim();
    if (needle.length < 1) return;
    const handle = window.setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(needle)}`)
        .then((response) => response.json())
        .then((data: { groups?: Group[] }) => setGroups(data.groups ?? []))
        .catch(() => setGroups([]));
    }, 120);
    return () => window.clearTimeout(handle);
  }, [query]);

  useEffect(() => {
    function onPointer(event: MouseEvent) {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <div className="relative" ref={boxRef}>
      <label className="sr-only" htmlFor={`${listId}-input`}>
        Search organizations, firms, lawmakers, bills, and issues
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          id={`${listId}-input`}
          value={query}
          onChange={(event) => {
            const next = event.target.value;
            setQuery(next);
            setOpen(true);
            if (!next.trim()) setGroups([]);
          }}
          onFocus={() => setOpen(true)}
          placeholder="Search"
          aria-autocomplete="list"
          aria-controls={listId}
          aria-expanded={open && query.trim().length > 0}
          className="h-9 w-[7.5rem] pl-7 sm:w-40"
        />
      </div>
      {open && query.trim() ? (
        <div
          id={listId}
          role="listbox"
          className="absolute top-full right-0 z-50 mt-1 max-h-[70vh] w-[min(22rem,calc(100vw-2rem))] overflow-auto rounded-md border border-border bg-background py-1"
        >
          {groups.length === 0 ? (
            <p className="px-3 py-2 text-sm text-muted-foreground">No matches.</p>
          ) : (
            groups.map((group) => (
              <div key={group.type} className="border-b border-border last:border-0">
                <p className="px-3 pt-2 pb-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                  {group.label}
                </p>
                {group.hits.map((hit) => (
                  <Link
                    key={`${hit.type}-${hit.id}`}
                    href={hit.href}
                    role="option"
                    onClick={() => {
                      setOpen(false);
                      setQuery("");
                    }}
                    className="block px-3 py-1.5 text-sm outline-none hover:bg-muted focus-visible:bg-muted"
                  >
                    <span className="font-medium text-foreground">{hit.title}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">{hit.subtitle}</span>
                  </Link>
                ))}
              </div>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}

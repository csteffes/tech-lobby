"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import { PartyMark } from "@/components/party-mark";
import { ScrollRow } from "@/components/scroll-row";
import { StagePill } from "@/components/ui-bits";

export type BillRow = {
  slug: string;
  label: string;
  title: string;
  stage: string;
  sponsor: string;
  sponsorParty: string | null;
  latestDate: string;
  latestText: string;
  lobbyists: number;
  carriedInto: string[];
};

const FILTERS = [
  { id: "default", label: "Lobbied or moving" },
  { id: "all", label: "All bills" },
  { id: "moved", label: "Moved past introduction" },
  { id: "passed", label: "Passed a chamber" },
  { id: "law", label: "Became law" },
  { id: "lobbied", label: "Named in lobbying filings" },
  { id: "carried", label: "Text carried into another bill" },
] as const;

export function BillExplorer({ rows }: { rows: BillRow[] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("default");
  const [limit, setLimit] = useState(40);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (filter === "default" && row.lobbyists === 0 && row.stage === "introduced") return false;
      if (filter === "moved" && row.stage === "introduced") return false;
      if (filter === "passed" && !row.stage.startsWith("passed") && !["law", "vetoed", "to-president"].includes(row.stage)) return false;
      if (filter === "law" && row.stage !== "law") return false;
      if (filter === "lobbied" && row.lobbyists === 0) return false;
      if (filter === "carried" && row.carriedInto.length === 0) return false;
      if (!needle) return true;
      return `${row.label} ${row.title} ${row.sponsor}`.toLowerCase().includes(needle);
    });
  }, [rows, query, filter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 border-y border-border py-3 sm:flex-row sm:items-center sm:justify-between">
        <ScrollRow wrap>
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setFilter(item.id);
                setLimit(40);
              }}
              className={
                filter === item.id
                  ? "border-b-2 border-foreground py-2 text-sm font-semibold whitespace-nowrap text-foreground"
                  : "border-b-2 border-transparent py-2 text-sm font-semibold whitespace-nowrap text-muted-foreground hover:text-foreground"
              }
            >
              {item.label}
            </button>
          ))}
        </ScrollRow>
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Bill number, title or sponsor"
          aria-label="Search bills"
          className="h-10 sm:max-w-xs"
        />
      </div>

      <p className="text-xs text-muted-foreground">
        {visible.length.toLocaleString()} {visible.length === 1 ? "bill" : "bills"}, newest action first
      </p>

      {visible.length === 0 ? (
        <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          No bills match. Try a shorter search.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {visible.slice(0, limit).map((row) => (
            <li key={row.slug} className="px-3 py-3 sm:px-4">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <Link href={`/bills/${row.slug}`} className="font-semibold text-foreground underline-offset-2 hover:underline">
                  {row.label}
                </Link>
                <span className="text-sm text-foreground">{row.title}</span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <StagePill stage={row.stage} />
                {row.sponsor ? (
                  <span className="inline-flex items-center gap-1.5">
                    {row.sponsorParty ? <PartyMark party={row.sponsorParty} /> : null}
                    {row.sponsor}
                  </span>
                ) : null}
                <span>· {row.latestDate}</span>
                {row.lobbyists > 0 ? (
                  <span>
                    · named by {row.lobbyists} {row.lobbyists === 1 ? "organization" : "organizations"} in lobbying filings
                  </span>
                ) : null}
                {row.carriedInto.length > 0 ? <span>· text found in {row.carriedInto.join(", ")}</span> : null}
              </div>
              <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">{row.latestText}</p>
            </li>
          ))}
        </ul>
      )}
      {visible.length > limit ? (
        <button
          type="button"
          onClick={() => setLimit((value) => value + 60)}
          className="w-full rounded-lg bg-muted px-4 py-2 text-xs font-medium text-foreground hover:bg-muted/80"
        >
          Show more ({visible.length - limit} remaining)
        </button>
      ) : null}
    </div>
  );
}

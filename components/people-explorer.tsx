"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { cn } from "cn";
import { PartyMark } from "@/components/party-mark";
import { Input } from "@/components/ui/input";

export type PersonRow = {
  id: string;
  slug: string;
  name: string;
  party: string | null;
  state: string;
  chamber: string;
  seat: string;
  committees: string[];
};

const selectClass = "h-11 w-full min-w-0 truncate rounded-md border border-input bg-background px-2 text-base focus-visible:outline-2 focus-visible:outline-ring lg:h-10 lg:text-sm";
const pageSize = 30;

export function PeopleExplorer({ people }: { people: PersonRow[] }) {
  const [query, setQuery] = useState("");
  const [party, setParty] = useState("all");
  const [state, setState] = useState("all");
  const [chamber, setChamber] = useState("all");
  const [committee, setCommittee] = useState("all");
  const [expanded, setExpanded] = useState(false);
  const [limit, setLimit] = useState(pageSize);
  const filtersId = useId();
  const active = [party, state, chamber, committee].filter((value) => value !== "all").length;

  const states = useMemo(() => [...new Set(people.map((person) => person.state))].sort(), [people]);
  const committees = useMemo(
    () => [...new Set(people.flatMap((person) => person.committees))].sort(),
    [people],
  );

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return people.filter((person) => {
      if (party !== "all" && !(person.party ?? "").startsWith(party)) return false;
      if (state !== "all" && person.state !== state) return false;
      if (chamber !== "all" && person.chamber !== chamber) return false;
      if (committee !== "all" && !person.committees.includes(committee)) return false;
      return !needle || `${person.name} ${person.state} ${person.chamber}`.toLowerCase().includes(needle);
    });
  }, [people, query, party, state, chamber, committee]);

  function reset() {
    setQuery("");
    setParty("all");
    setState("all");
    setChamber("all");
    setCommittee("all");
    setLimit(pageSize);
  }

  return (
    <div className="min-w-0 space-y-3">
      <div
        className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]"
        onChange={() => setLimit(pageSize)}
      >
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search members"
          aria-label="Search members"
          className="h-11 lg:h-10"
        />
        <button
          type="button"
          className="rounded-md border border-input px-3 text-sm font-medium lg:hidden"
          aria-expanded={expanded}
          aria-controls={filtersId}
          onClick={() => setExpanded(!expanded)}
        >
          Filters{active > 0 ? ` (${active})` : ""}
        </button>
        <div
          id={filtersId}
          className={cn(
            "col-span-full min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 lg:col-span-1 lg:grid lg:grid-cols-4",
            expanded ? "grid" : "hidden",
          )}
        >
          <select value={party} onChange={(event) => setParty(event.target.value)} aria-label="Party" className={selectClass}>
            <option value="all">All parties</option>
            <option value="Democrat">Democrat</option>
            <option value="Republican">Republican</option>
            <option value="Independent">Independent</option>
          </select>
          <select value={state} onChange={(event) => setState(event.target.value)} aria-label="State" className={selectClass}>
            <option value="all">All states</option>
            {states.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
          <select value={chamber} onChange={(event) => setChamber(event.target.value)} aria-label="Chamber" className={selectClass}>
            <option value="all">House and Senate</option>
            <option value="House">House</option>
            <option value="Senate">Senate</option>
          </select>
          <select value={committee} onChange={(event) => setCommittee(event.target.value)} aria-label="Committee" className={selectClass}>
            <option value="all">All committees</option>
            {committees.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </div>
      </div>
      {committee !== "all" && <p className="text-sm [overflow-wrap:anywhere]">{committee}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p role="status" className="text-muted-foreground">
          {visible.length > limit ? `Showing ${limit} of ` : null}
          {visible.length} {visible.length === 1 ? "member" : "members"}
        </p>
        {(active > 0 || query) && (
          <button type="button" onClick={reset} className="text-primary underline-offset-2 hover:underline">
            Clear filters
          </button>
        )}
      </div>
      <ul className="grid grid-cols-1 gap-x-6 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {visible.slice(0, limit).map((person) => (
          <li key={person.id} className="border-t">
            <Link
              href={`/people/${person.slug}`}
              className="flex min-h-11 items-center gap-2 py-2 underline-offset-2 hover:underline"
            >
              <PartyMark party={person.party} />
              <span className="min-w-0 [overflow-wrap:anywhere]">{person.name}</span>
              <span className="ml-auto shrink-0 text-xs text-muted-foreground">{person.seat.split(",")[0]}</span>
            </Link>
          </li>
        ))}
      </ul>
      {limit < visible.length && (
        <button
          type="button"
          onClick={() => setLimit(limit + pageSize)}
          className="min-h-11 text-sm font-medium text-primary underline-offset-2 hover:underline"
        >
          Show {Math.min(pageSize, visible.length - limit)} more members
        </button>
      )}
    </div>
  );
}

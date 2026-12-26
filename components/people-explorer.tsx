"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { PartyMark } from "@/components/party-mark";
import { Input } from "@/components/ui/input";

export type PersonRow = {
  id: string;
  slug: string;
  name: string;
  last: string;
  party: string | null;
  state: string;
  chamber: string;
  seat: string;
  committees: string[];
};

export function PeopleExplorer({ people }: { people: PersonRow[] }) {
  const [query, setQuery] = useState("");
  const [party, setParty] = useState("all");
  const [state, setState] = useState("all");
  const [chamber, setChamber] = useState("all");
  const [committee, setCommittee] = useState("all");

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
      if (!needle) return true;
      return `${person.name} ${person.state} ${person.chamber}`.toLowerCase().includes(needle);
    });
  }, [people, query, party, state, chamber, committee]);

  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search members" aria-label="Search members" className="h-10" />
        <select value={party} onChange={(event) => setParty(event.target.value)} aria-label="Party" className="h-9 rounded-md border border-input bg-background px-2.5 text-sm">
          <option value="all">All parties</option>
          <option value="Democrat">Democrat</option>
          <option value="Republican">Republican</option>
          <option value="Independent">Independent</option>
        </select>
        <select value={state} onChange={(event) => setState(event.target.value)} aria-label="State" className="h-9 rounded-md border border-input bg-background px-2.5 text-sm">
          <option value="all">All states</option>
          {states.map((item) => (
            <option key={item} value={item}>{item}</option>
          ))}
        </select>
        <select value={chamber} onChange={(event) => setChamber(event.target.value)} aria-label="Chamber" className="h-9 rounded-md border border-input bg-background px-2.5 text-sm">
          <option value="all">House and Senate</option>
          <option value="House">House</option>
          <option value="Senate">Senate</option>
        </select>
        <select value={committee} onChange={(event) => setCommittee(event.target.value)} aria-label="Committee" className="h-9 rounded-md border border-input bg-background px-2.5 text-sm">
          <option value="all">All committees</option>
          {committees.map((item) => (
            <option key={item} value={item}>{item}</option>
          ))}
        </select>
      </div>
      <p className="text-xs text-muted-foreground">{visible.length.toLocaleString()} members match. Filters use the official member file.</p>
      <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((person) => (
          <li key={person.id} className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-2">
              <PartyMark party={person.party} />
              <Link href={`/people/${person.slug}`} className="truncate underline-offset-2 hover:underline">
                {person.name}
              </Link>
            </span>
            <span className="shrink-0 text-xs text-muted-foreground">{person.seat.split(",")[0]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

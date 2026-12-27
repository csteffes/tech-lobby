"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { DirectoryTools } from "@/components/dashboard";
import { PeopleDashboard } from "@/components/people-dashboard";
import { formatRankedMoney } from "@/lib/format";
import { PartyLegend, PartyMark } from "@/components/party-mark";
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
  sponsored: number;
  participates: boolean;
  spending?: { support: number; oppose: number };
};

const selectClass = "h-11 w-full min-w-0 truncate rounded-md border border-input bg-background px-2 text-base focus-visible:outline-2 focus-visible:outline-ring lg:h-10 lg:text-sm";
const pageSize = 30;

export function PeopleExplorer({ people, cycle }: { people: PersonRow[]; cycle: number }) {
  const [query, setQuery] = useState("");
  const [party, setParty] = useState("all");
  const [state, setState] = useState("all");
  const [chamber, setChamber] = useState("all");
  const [committee, setCommittee] = useState("all");
  const [sort, setSort] = useState("name");
  const [limit, setLimit] = useState(pageSize);
  const active = [party, state, chamber, committee].filter((value) => value !== "all").length;

  const states = useMemo(() => [...new Set(people.map((person) => person.state))].sort(), [people]);
  const committees = useMemo(
    () => [...new Set(people.flatMap((person) => person.committees))].sort(),
    [people],
  );

  const matching = useMemo(() => people.filter((person) =>
    (party === "all" || person.party?.startsWith(party)) &&
    (state === "all" || person.state === state) &&
    (chamber === "all" || person.chamber === chamber) &&
    (committee === "all" || person.committees.includes(committee))
  ), [people, party, state, chamber, committee]);
  const leaders = matching.filter((p) => p.sponsored).sort((a, b) => b.sponsored - a.sponsored);
  const targeted = matching.filter((p) => p.spending).sort((a, b) =>
    (b.spending!.support + b.spending!.oppose) - (a.spending!.support + a.spending!.oppose));
  const ordered = sort === "sponsors" ? leaders : sort === "spending" ? targeted : matching;
  const needle = query.trim().toLowerCase();
  const visible = ordered.filter((p) => !needle || `${p.name} ${p.state} ${p.chamber}`.toLowerCase().includes(needle));

  function reset() {
    setParty("all");
    setState("all");
    setChamber("all");
    setCommittee("all");
    setLimit(pageSize);
  }

  return (
    <div className="min-w-0 space-y-4">
      <DirectoryTools label="Filter members" count={active} search={
        <Input
          type="search"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setLimit(pageSize); }}
          placeholder="Search members"
          aria-label="Search members"
          className="h-11 lg:h-10"
        />
      }>
          <select value={party} onChange={(event) => { setParty(event.target.value); setLimit(pageSize); }} aria-label="Party" className={selectClass}>
            <option value="all">All parties</option>
            <option value="Democrat">Democrat</option>
            <option value="Republican">Republican</option>
            <option value="Independent">Independent</option>
          </select>
          <select value={state} onChange={(event) => { setState(event.target.value); setLimit(pageSize); }} aria-label="State" className={selectClass}>
            <option value="all">All states</option>
            {states.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
          <select value={chamber} onChange={(event) => { setChamber(event.target.value); setLimit(pageSize); }} aria-label="Chamber" className={selectClass}>
            <option value="all">House and Senate</option>
            <option value="House">House</option>
            <option value="Senate">Senate</option>
          </select>
          <select value={committee} onChange={(event) => { setCommittee(event.target.value); setLimit(pageSize); }} aria-label="Committee" className={selectClass}>
            <option value="all">All committees</option>
            {committees.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
      </DirectoryTools>
      <PeopleDashboard people={matching} leaders={leaders} filters={{ party, chamber, state, committee }}
        onSelect={(nextParty, nextChamber) => {
          setParty(nextParty);
          setChamber(nextChamber);
          setLimit(pageSize);
        }} clear={reset} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading text-xl font-bold">Current members</h2>
        <PartyLegend />
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {[["name", "All members"], ["sponsors", "Most bills sponsored"], ["spending", "Super PAC spending"]].map(([id, label]) => (
          <button type="button" key={id} aria-pressed={sort === id}
            className="min-h-9 border-b-2 border-transparent text-muted-foreground aria-pressed:border-primary aria-pressed:font-medium aria-pressed:text-primary"
            onClick={() => { setSort(id); setLimit(pageSize); }}>{label}</button>
        ))}
      </div>
      {sort === "spending" && <p className="text-xs text-muted-foreground">
        Tracked independent spending for or against current members in the {cycle - 1}–{String(cycle).slice(-2)} cycle. Spending alone cannot explain a vote.
      </p>}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p role="status" className="text-muted-foreground">
          {visible.length > limit ? `Showing ${limit} of ` : null}
          {visible.length} {visible.length === 1 ? "member" : "members"}
        </p>
        {(active > 0 || query) && (
          <button type="button" onClick={() => { reset(); setQuery(""); }} className="text-primary underline-offset-2 hover:underline">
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
              <span className="ml-auto shrink-0 text-right text-xs text-muted-foreground">
                {person.seat.split(",")[0]}
                {sort === "sponsors" && <strong className="block text-foreground">{person.sponsored} {person.sponsored === 1 ? "bill" : "bills"}</strong>}
                {sort === "spending" && person.spending && <>
                  {person.spending.support > 0 && <strong className="block text-foreground">{formatRankedMoney(person.spending.support)} for</strong>}
                  {person.spending.oppose > 0 && <strong className="block text-foreground">{formatRankedMoney(person.spending.oppose)} against</strong>}
                </>}
              </span>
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

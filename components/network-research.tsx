"use client";

import { useState, type ReactNode } from "react";
import { ArrowUpRight, ChevronDown, Search } from "lucide-react";
import Link from "next/link";
import { formatDateShort } from "@/lib/format";
import {
  coveredRole, nameOnly, selectNetworkResearch, type EvidenceRef, type ResearchMatch,
  type ResearchSelection, type ResearchView,
} from "@/lib/network-research-view";
import styles from "./network-research.module.css";

type Display = ResearchSelection & { view: ResearchView };

function plural(count: number, label: string) {
  return count.toLocaleString("en-US") + " " + label + (count === 1 ? "" : "s");
}

function currency(amount: number) {
  return amount.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0 });
}

function External({ url, children }: { url: string; children: ReactNode }) {
  return <a href={url} target="_blank" rel="noreferrer">{children}<ArrowUpRight size={13} aria-hidden /></a>;
}

function Sources({ entries, display, person, issue }: {
  entries: EvidenceRef[]; display: Display; person?: number; issue?: number;
}) {
  const [more, setMore] = useState(false);
  const { data, view, research } = display;
  return (
    <>
      <ul className={styles.sources}>
        {entries.slice(0, more ? undefined : 8).map((entry, i) => {
          const { firm, company, report } = entry;
          const sample = issue !== undefined && i < (view.pair ? 2 : 1)
            ? research.excerpts[entry.row[5][entry.row[1].indexOf(issue)]] : null;
          return (
            <li key={report.url}>
              <External url={report.url}>
                {data.periods[report.quarter].label} · {view.clients.get(company)} · {view.firms.get(firm)}
              </External>
              {person !== undefined && coveredRole(research, entry, person) && <span>Prior government role listed</span>}
              {sample && <q>{sample}</q>}
            </li>
          );
        })}
      </ul>
      {entries.length > 8 && <button type="button" className={styles.more} aria-expanded={more} onClick={() => setMore(!more)}>
        {more ? "Show fewer reports" : "Show all " + entries.length + " reports"}
      </button>}
    </>
  );
}

type Group = "people" | "issues" | "bills";

function EvidenceRow({ item, group, display }: { item: ResearchMatch; group: Group; display: Display }) {
  const [open, setOpen] = useState(false);
  const { view, research, firm } = display;
  const { refs: entries, index } = item;
  const person = group === "people" ? research.people[index] : null;
  const bill = group === "bills" ? research.bills[index] : null;
  const label = person?.name ?? bill?.label ?? research.issues[index];
  const clients = new Set(entries.map((r) => r.company)).size;
  const dates = new Set(entries.map((r) => r.report.quarter)).size;
  const detail = person && !firm ? view.firms.get(entries[0].firm)
    : firm && !display.companies.length ? plural(clients, "client") : plural(dates, "quarter");
  return (
    <li className={styles.row}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className={styles.name}>{label}<small>{detail}</small></span>
        <span className={styles.count}>{plural(entries.length, "report")}<ChevronDown aria-hidden size={15} /></span>
      </button>
      {open && (
        <div className={styles.evidence}>
          {bill && <Link prefetch={false} href={"/bills/" + bill.slug}>{bill.title} →</Link>}
          {person && <p>
            {nameOnly(item)
              ? "Matched by name within this firm. Some filings lack a lobbyist ID, so namesakes are possible."
              : "Federal lobbyist ID " + person.id + " appears in each listed report."}
          </p>}
          <Sources display={display} entries={entries} person={person ? index : undefined} issue={group === "issues" ? index : undefined} />
        </div>
      )}
    </li>
  );
}

function EvidenceList({ group, display, empty }: { group: Group; display: Display; empty: string }) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(5);
  const [firmFilter, setFirmFilter] = useState("");
  const all = display.view[group];
  if (!all.length) return <p className={styles.empty}>{empty}</p>;
  const text = query.toLowerCase().trim();
  const firmCounts = new Map<string, number>();
  if (group === "people" && display.view.pair) {
    for (const match of all) {
      const slug = match.refs[0].firm;
      firmCounts.set(slug, (firmCounts.get(slug) ?? 0) + 1);
    }
  }
  const matches = all.filter(({ index, refs: entries }) =>
    (!firmFilter || entries[0].firm === firmFilter) &&
    (!text || display.research.people[index].name.toLowerCase().includes(text) ||
    entries.some((r) => [display.view.clients.get(r.company), display.view.firms.get(r.firm)]
      .some((name) => name?.toLowerCase().includes(text)))));
  return (
    <>
      {firmCounts.size > 1 && (
        <div className={styles.filters} role="group" aria-label="Filter lobbyists by firm">
          {[["", all.length] as const, ...firmCounts].map(([slug, count]) => (
            <button key={slug} type="button" aria-pressed={firmFilter === slug} onClick={() => {
              setFirmFilter(slug); setLimit(5); setQuery("");
            }}>
              {display.view.firms.get(slug) ?? "All firms"} · {count}
            </button>
          ))}
        </div>
      )}
      {group === "people" && all.length > 6 && (
        <label className={styles.search}>
          <Search aria-hidden size={15} />
          <input type="search" value={query} placeholder="Find a lobbyist, firm or client" aria-label="Find a lobbyist, firm or client"
            onChange={(e) => { setQuery(e.target.value); setLimit(5); }} />
        </label>
      )}
      {(text || firmFilter) && <p role="status" className={matches.length ? "sr-only" : styles.empty}>
        {matches.length ? plural(matches.length, "matching lobbyist") : "No matching lobbyists. Try another name."}
      </p>}
      <ul>
        {matches.slice(0, limit).map((item) => <EvidenceRow key={item.index} group={group} display={display} item={item} />)}
      </ul>
      {matches.length > 5 && (
        <button type="button" className={styles.more} onClick={() => setLimit(limit >= matches.length ? 5 : limit + 10)}>
          {limit >= matches.length ? "Show fewer" : "Show more · " + (matches.length - limit) + " remaining"}
        </button>
      )}
    </>
  );
}

function Coverage({ view }: { view: ResearchView }) {
  const eligible = view.reports.filter((r) => r.row[1].length).length;
  return eligible < view.reports.length && (
    <p className={styles.gap}>
      {view.reviewed < view.reports.length
        ? "Activity details available for " + view.reviewed + " of " + view.reports.length + " reports."
        : !eligible ? "No AI issue entry in this selection lists the House or Senate."
        : "AI and congressional contact appear together on an issue entry in " + eligible + " of " + plural(view.reports.length, "report") + "."}
    </p>
  );
}

function Lobbyists({ display }: { display: Display }) {
  const { pair, reviewed, people } = display.view;
  const byName = people.filter(nameOnly).length;
  return (
    <div className={styles.people}>
      <div>
        <h3>{pair ? "Listed for both clients" : "Lobbyists on AI issues"} · {people.length}</h3>
        <p>{pair && people.length
          ? "The same firm listed each name for both clients in the same quarter, on AI entries naming the House or Senate."
          : "We count names on AI issue entries listing the House or Senate." + (people.length ? " Open a name to read the reports." : "")}</p>
        {byName > 0 ? <p>For {plural(byName, "name")}, at least one source lacks a lobbyist ID. We use exact names within each firm when IDs are missing.</p>
          : pair && people.length > 0 && <p>{people.length === 1 ? "The match uses a federal lobbyist ID." : "Each match uses a federal lobbyist ID."}</p>}
        {people.length > 0 && <p>A listing alone doesn’t identify the official contacted or establish coordination.</p>}
        <Coverage view={display.view} />
      </div>
      <div>
        <EvidenceList display={display} group="people" empty={reviewed
          ? pair ? "No matching lobbyist names in the available entries." : "No individual lobbyists listed in the available AI entries."
          : "Lobbyist names are unavailable for this selection."} />
      </div>
    </div>
  );
}

function Issues({ display }: { display: Display }) {
  const { pair, issues, bills, reviewed } = display.view;
  return (
    <div className={styles.subjects}>
      <div>
        <h3>{pair ? "Shared issue areas" : "Issue areas"} · {issues.length}</h3>
        <p>Federal categories on AI entries listing Congress{pair ? " for both clients at the same firm in the same quarter" : ""}. A category can cover different proposals.</p>
        <Coverage view={display.view} />
        <EvidenceList group="issues" display={display} empty={reviewed ? "No matching issue areas in the available entries." : "Issue areas unavailable."} />
      </div>
      <div>
        <h3>{pair ? "Bills named for both clients" : "Bills named"} · {bills.length}</h3>
        <p>Tracked bill numbers anywhere in {pair ? "both clients’ reports for the same firm and quarter" : "these reports"}. A mention alone doesn’t indicate support or opposition.</p>
        <EvidenceList group="bills" display={display} empty={pair ? "No verified bill number appears in both sets of reports." : "No verified bill numbers found in these filings."} />
      </div>
    </div>
  );
}

function RecordList({ rows }: { rows: ReactNode[] }) {
  const [more, setMore] = useState(false);
  if (!rows.length) return <p className={styles.empty}>No linked records in this dataset.</p>;
  return (
    <>
      <ul>{rows.slice(0, more ? undefined : 2)}</ul>
      {rows.length > 2 && <button type="button" className={styles.more} aria-expanded={more} onClick={() => setMore(!more)}>
        {more ? "Show fewer" : "Show all " + rows.length}
      </button>}
    </>
  );
}

function Related({ display }: { display: Display }) {
  const { view, data, quarter, research } = display;
  const end = data.periods[quarter < 0 ? 3 : quarter];
  const positions = view.context.filter((c) => c.position);
  const moves = view.context.flatMap((c) => c.moves.map((move) => ({ ...move, name: c.name })));
  const moveRows = moves.map((move) => (
    <li key={move.name + move.label + move.date}>
      <strong>{move.label} · {move.name}</strong><p>{move.text}</p>
      <External url={move.url}>Source · {formatDateShort(move.date)}</External>
    </li>
  ));
  const covered = view.people.flatMap(({ refs: entries, index }) => {
    const entry = entries.find((r) => coveredRole(research, r, index));
    return entry ? [{ index, entry }] : [];
  });
  return (
    <>
      <p className={styles.note}>These records concern the companies or people in this selection. They don’t establish what a firm advocated or how a contribution was used.</p>
      <div className={styles.context}>
        <div>
          <h3>Policy positions</h3>
          <p>Latest documented statement per company through {end.label}.</p>
          <RecordList rows={positions.map(({ slug, name, position }) => (
            <li key={slug}>
              <strong>{name} · {position!.label}</strong>
              <p>{position!.text}</p>
              <External url={position!.url}>Source · {formatDateShort(position!.date)}</External>
              <Link href={"/companies/" + slug + "?tab=positions&period=" + end.id} prefetch={false}>More positions →</Link>
            </li>
          ))} />
          {view.pair && positions.length === 2 && (
            <Link href={"/compare?orgs=" + positions.map((c) => c.compare).join(",")} prefetch={false}>Compare current positions →</Link>
          )}
        </div>
        <div>
          <h3>Campaign money</h3>
          <p>{research.cycle} federal election cycle. Individual gifts are separate from PAC activity and lobbying.</p>
          <RecordList rows={view.context.filter((c) => c.employees || c.pac).map(({ name, slug, employees, pac }) => (
            <li key={slug}>
              <strong>{name}</strong>
              {employees && <p>Donors listing {name} as employer gave {currency(employees.amount)} across {plural(employees.count, "itemized contribution")}.</p>}
              {pac && <>
                {pac.gifts > 0 && <p>The affiliated PAC reported {currency(pac.gifts)} in itemized gifts to federal candidates.</p>}
                <External url={pac.url}>PAC at the FEC</External>
              </>}
              <Link href={"/companies/" + slug + "?tab=money"} prefetch={false}>Campaign records →</Link>
            </li>
          ))} />
        </div>
        <div>
          <h3>Revolving door</h3>
          <p>Public jobs listed in the filings and documented moves through {end.label}.</p>
          <RecordList rows={[
            ...moveRows.slice(0, 1),
            ...covered.map(({ index, entry }) => (
              <li key={index}>
                <strong>{research.people[index].name} · {view.firms.get(entry.firm)}</strong>
                <p>{coveredRole(research, entry, index)}</p>
                <External url={entry.report.url}>Filing · {data.periods[entry.report.quarter].label}</External>
              </li>
            )),
            ...moveRows.slice(1),
          ]} />
          {moves.length > 0 && <Link href="/door" prefetch={false}>All documented moves →</Link>}
        </div>
      </div>
    </>
  );
}

const sections = ["Lobbyists", "Issues & bills", "Related records"] as const;

export function NetworkResearch(props: ResearchSelection) {
  const [active, setActive] = useState(0);
  const { data, quarter, firm, companies } = props;
  if (!firm && !companies.length) return null;
  const view = selectNetworkResearch(props);
  const display = { ...props, view };
  const label = [
    firm && view.firms.get(firm),
    companies.map((slug) => view.clients.get(slug)).join(" + "),
  ].filter(Boolean).join(" · ");
  const period = quarter < 0 ? data.periods[0].label + " – " + data.periods[3].label : data.periods[quarter].label;
  const key = [firm, ...companies, period].join("/");
  return (
    <section id="network-research" aria-labelledby="research-title" className={styles.root}>
      <div className={styles.heading}>
        <div>
          <h2 id="research-title" className="font-heading">Behind the filings</h2>
          <p>{label} · {period} · <span className="whitespace-nowrap">{plural(view.reports.length, "report")}</span></p>
        </div>
        <div role="group" aria-label="Research view" className={styles.options}>
          {sections.map((section, i) => (
            <button key={section} type="button" aria-pressed={active === i} onClick={() => setActive(i)}>{section}</button>
          ))}
        </div>
      </div>
      <div key={key}>
        {active !== 2 && !view.reports.length ? (
          <p className={styles.empty}>{view.pair ? "No reports match both clients at the same firm in the same quarter for this selection." : "No qualifying filings in this period."}</p>
        ) : active === 0 ? <Lobbyists display={display} /> : active === 1 ? <Issues display={display} /> : <Related display={display} />}
      </div>
    </section>
  );
}

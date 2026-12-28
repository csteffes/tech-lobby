import { Suspense } from "react";
import Link from "next/link";
import { PageHeading, SourceLink } from "@/components/ui-bits";
import { formatDay } from "@/lib/congress";
import { indexStateBills } from "@/lib/state-bills";
import source from "@/data/state-bills.json";

export const metadata = {
  title: "State AI bills · Lobbied",
  description: "Search selected state AI measures by topic, bill number, state and status. Check the latest reported action and follow the source to the legislative text.",
};

const states: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado",
  CT: "Connecticut", DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia",
  HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas",
  KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts",
  MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
  NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico",
  NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma",
  OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota",
  TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington",
  WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};
const sessions = new Map(source.sessions.map(s => [s.id, s]));
const measures = indexStateBills(source);
const statuses = [...new Set(measures.map(r => r.displayStatus))].sort();
const pilot = source.mode === "pilot";
const examined = source.sessions.reduce((sum, s) => sum + s.examined, 0);
const link = "font-medium text-primary underline-offset-2 hover:underline";
const control = "h-11 min-w-0 rounded-md border bg-background px-3 text-sm";
const size = 25;
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default function StateBills(props: Props) {
  return (
    <main className="page-shell gap-6">
      <Link href="/research" className={link + " text-sm"}>← Research</Link>
      <PageHeading title="State AI bills"
        eyebrow={`${pilot ? "Selected bills" : "LegiScan search"} · Latest check ${formatDay(source.checkedAt)}`}>
        {pilot ? `This pilot covers ${source.records.length} hand-selected bills in ${source.jurisdictions.length} states. `
          : `We screened ${examined.toLocaleString("en-US")} measures across all 50 states and DC for AI terms in their titles and descriptions. `}
        Follow each bill to its text and history. These records provide legislative context.
        They don’t establish lobbying activity or anyone’s position on a bill.
      </PageHeading>
      <details className="max-w-3xl text-sm leading-6 text-muted-foreground">
        <summary className="cursor-pointer font-medium text-foreground">Coverage and sources</summary>
        <p className="mt-2">
          {pilot ? "We checked individual bill records and wrote short summaries. Other measures may be missing, even in the states listed here. "
            : `We refresh sessions ending in ${Number(source.checkedAt.slice(0, 4)) - 1} or later, including prefiled bills for the following year. Older sessions stay searchable with their last check date. We look for artificial intelligence, machine learning, large language models, deepfakes, automated decision-making and selected AI phrases. We show excerpts. Terms found only in bill text can be missed. `}
          <SourceLink href={source.source}>LegiScan LLC</SourceLink> supplies the status labels. “Passed” may include resolutions.
          We group actions dated after our check under “Future-dated” until we can confirm them.
          Check the original legislation for its legal effect. LegiScan API data is licensed under{" "}
          <SourceLink href={source.license}>CC BY 4.0</SourceLink>.
        </p>
      </details>
      <Suspense fallback={<p className="text-sm">Loading state bills…</p>}>
        <Results {...props} />
      </Suspense>
    </main>
  );
}

function normalize(text: string) {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "").replace(/([a-z])0+(?=\d)/g, "$1");
}

async function Results({ searchParams }: Props) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 150) : "";
  const state = source.jurisdictions.find(s => params.state === s) ?? "";
  const status = statuses.find(s => params.status === s) ?? "";
  const query = normalize(q);
  const matches = measures.filter(r => {
    if ((state && r.state !== state) || (status && r.displayStatus !== status)) return false;
    if (!query) return true;
    return [r.state + r.number, states[r.state] + r.number, r.title, r.description,
      sessions.get(r.sessionId)?.name ?? ""].some(field => normalize(field).includes(query));
  });
  const pages = Math.max(1, Math.ceil(matches.length / size));
  const requested = typeof params.page === "string" ? parseInt(params.page, 10) : 1;
  const page = Math.min(pages, Math.max(1, requested || 1));
  const href = (n: number) => "?" + new URLSearchParams({ q, state, status, page: String(n) }) + "#results";
  return (
    <section id="results" className="max-w-4xl scroll-mt-24 space-y-4">
      <form action="/research/states#results" className="grid grid-cols-2 gap-2 md:grid-cols-[1fr_auto_auto_auto]">
        <input name="q" aria-label="Bill number, topic or session" type="search" defaultValue={q}
          placeholder="Bill number, topic or session" className={control + " col-span-2 md:col-span-1"} />
        <select name="state" aria-label="Jurisdiction" defaultValue={state} className={control}>
          <option value="">{pilot ? "All listed states" : "All jurisdictions"}</option>
          {Object.keys(states).filter(s => source.jurisdictions.includes(s)).map(s =>
            <option key={s} value={s}>{states[s]}</option>)}
        </select>
        <select name="status" aria-label="Legislative status" defaultValue={status} className={control}>
          <option value="">All statuses</option>
          {statuses.map(s => <option key={s}>{s}</option>)}
        </select>
        <button className="col-span-2 h-11 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground md:col-span-1">
          Search
        </button>
      </form>
      <div className="flex flex-wrap justify-between gap-2 text-sm text-muted-foreground" role="status">
        <span>{matches.length.toLocaleString("en-US")} {matches.length === 1 ? "measure" : "measures"} · {status === "Future-dated" ? "Earliest date first" : "Latest action first"}</span>
        {(q || state || status) && <Link href="/research/states#results" className={link}>Clear filters</Link>}
      </div>
      <div className="divide-y border-y">
        {matches.slice((page - 1) * size, page * size).map(r => (
          <article key={r.id} className="space-y-2 py-5 text-sm [overflow-wrap:anywhere]">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <p className="font-semibold">{states[r.state]} · {r.number}
                <span className="font-normal text-muted-foreground"> · {sessions.get(r.sessionId)?.name}</span>
              </p>
              <p className="text-xs font-semibold text-muted-foreground">{r.displayStatus}</p>
            </div>
            <h2 className="font-heading text-xl font-bold leading-snug">
              <a href={r.url} className="hover:text-primary hover:underline">{r.title || r.number} ↗</a>
            </h2>
            {r.description && r.description !== r.title && <p className="max-w-3xl leading-6">{r.description}</p>}
            <p className="leading-5 text-muted-foreground">
              {r.archivedCheckedAt && <>Archived · Last checked {formatDay(r.archivedCheckedAt)}{" · "}</>}
              {r.future && r.lastActionDate
                ? <>LegiScan lists “{r.status}” with an action dated {formatDay(r.lastActionDate)} after our check{" · "}</>
                : r.lastAction && <>{r.lastActionDate ? formatDay(r.lastActionDate) : "Latest action"} · </>}
              {r.lastAction && <>{r.lastAction}{" · "}</>}
              <SourceLink href={r.url}>Text and history</SourceLink>
            </p>
          </article>
        ))}
        {!matches.length && <p className="py-5 text-sm">No measures matched these filters. Try a shorter phrase or clear the filters.</p>}
      </div>
      {pages > 1 && <nav aria-label="State bill pages" className="flex items-center gap-5 text-sm">
        {page > 1 && <Link href={href(page - 1)} className={link}>← Previous</Link>}
        <span>Page {page} of {pages}</span>
        {page < pages && <Link href={href(page + 1)} className={link}>Next →</Link>}
      </nav>}
    </section>
  );
}

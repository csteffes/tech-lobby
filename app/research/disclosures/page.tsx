import { readFile } from "node:fs/promises";
import path from "node:path";
import Link from "next/link";
import { Suspense } from "react";
import { LoadingState } from "@/components/loading-state";
import { EmptyNote, PageHeading, SourceLink } from "@/components/ui-bits";
import registrations from "@/data/lda-registrations.json";
import related from "@/data/lda-related.json";
import { formatDay } from "@/lib/congress";
import { withQuery } from "@/lib/query";

export const metadata = {
  title: "Lobbying registrations and contributions · Lobbied",
  description: "Search federal LD-1 registrations mentioning AI and separate LD-203 reports from lobbyists and registrants.",
};

type Registration = (typeof registrations.records)[number];
type Lead = (typeof related)[number];
type Payment = {
  type: string; contributor: string; payee: string; honoree: string; date: string; amount: number | null;
};
type Report = {
  periodId: string; houseDocument: string; registrantId: string; registrant: string; filer: string;
  role: "lobbyist" | "organization"; postedLocal: string; amended: boolean; replaces: string[];
  noContributions: boolean; pacs: string[]; items: Payment[];
};
type Contributions = {
  checkedAt: string; periods: { id: string; archive: string; held: number }[]; reports: Report[];
};
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const base = "/research/disclosures";
const link = "text-sm font-medium text-primary underline-offset-2 hover:underline";
const control = "min-h-11 min-w-0 rounded-md border bg-background px-3 text-sm";
const dim = "text-xs leading-5 text-muted-foreground";
const number = (n: number) => n.toLocaleString("en-US");
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const terms = (s: string) => s.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const periodLabel = (s: string) => s.includes("-h") ? (s.endsWith("1") ? "Jan–Jun " : "Jul–Dec ") + s.slice(0, 4) : s.replace("-q", " Q");

// Keep the full line-item dataset on the server. Only send the selected page.
let loaded: Contributions | undefined;
async function contributions() {
  if (!loaded) loaded = JSON.parse(await readFile(path.join(process.cwd(), "data", "ld203.json"), "utf8")) as Contributions;
  return loaded;
}

export default function Disclosures(props: Props) {
  return (
    <main className="page-shell gap-6">
      <Link href="/research/records" className={link}>← Public records</Link>
      <PageHeading title="Lobbying registrations and contributions">
        Follow new lobbying engagements and see what registered organizations and individual lobbyists disclosed.
        These forms are separate from the <Link href="/filings" className={link}>quarterly lobbying reports</Link> used in rankings.
      </PageHeading>
      <Suspense fallback={<LoadingState label="Loading disclosures…" />}>
        <Results {...props} />
      </Suspense>
      <p className={dim}>To verify a record, open its House ZIP and find the listed XML file. You can also search <SourceLink href="https://lda.gov/">LDA.gov</SourceLink> by filer.</p>
    </main>
  );
}

async function Results({ searchParams }: Props) {
  const params = await searchParams;
  const data = params.view === "contributions" ? await contributions() : undefined;
  const leads = params.view === "related";
  const view = data ? "contributions" : leads ? "related" : undefined;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 150) : "";
  const query = terms(q);
  const match = (...values: string[]) => values.some(value => terms(value).includes(query));
  const years = [...new Set(registrations.records.map(r => r.signedLocal.slice(0, 4)))];
  const periods = (leads ? [...new Set(related.map(r => r.periodId))] : data?.periods.map(p => p.id) ?? years).sort().reverse();
  const period = periods.find(p => p === params.period);
  const filters = data ? [["lobbyist", "Lobbyists"], ["organization", "Organizations"], ["empty", "No contributions"], ["amended", "Amendments"]]
    : leads ? [["variant", "AI spelling variants"], ["topic", "Related policy"]] : [["RR", "New registrations"], ["RA", "Amendments"]];
  const form = filters.find(([key]) => params.form === key)?.[0];
  const entries: (Registration | Report | Lead)[] = leads ? related.filter(r =>
    (!period || period === r.periodId) && (!form || (form === "variant") === r.variant) &&
    (!query || match(r.houseDocument, r.houseId, r.client, r.registrant, r.excerpt, r.term))) : data ? data.reports.filter(r =>
    (!period || r.periodId === period) &&
    (!form || form === r.role || (form === "empty" && r.noContributions) || (form === "amended" && r.amended)) &&
    (!query || match(r.filer, r.registrant, r.registrantId, r.houseDocument, ...r.pacs) ||
      r.items.some(i => match(i.payee, i.contributor, i.honoree)))) :
    registrations.records.filter(r => (!period || r.signedLocal.startsWith(period)) && (!form || form === r.formType) &&
      (!query || match(r.houseDocument, r.houseId, r.client, r.registrant, r.specificIssues, ...r.affiliates, ...r.foreignEntities)))
      .sort((a, b) => b.signedLocal.localeCompare(a.signedLocal));
  const limit = 15;
  const pages = Math.max(1, Math.ceil(entries.length / limit));
  const page = Math.min(pages, Math.max(1, parseInt(String(params.page), 10) || 1));
  const href = (n: number) => withQuery(base, { view, q, period, form, page: n }) + "#results";
  const placeholder = leads ? "Client, registrant, term or document" : data ? "Filer, registrant, payee, PAC or document" : "Client, registrant, affiliate, issue or document";
  return (
    <section className="max-w-4xl space-y-5">
      <nav aria-label="Disclosure forms" className="flex flex-wrap gap-5 border-b">
        {[[base, "LD-1 registrations"], [base + "?view=contributions", "LD-203 contributions"], [base + "?view=related", "Related LD-2 reports"]].map(([url, label]) => (
          <Link key={url} href={url} aria-current={url === (view ? base + "?view=" + view : base) ? "page" : undefined}
            className="border-b-2 border-transparent pb-2.5 text-sm font-semibold text-muted-foreground hover:text-primary aria-[current=page]:border-primary aria-[current=page]:text-primary">
            {label}
          </Link>
        ))}
      </nav>
      <div className="max-w-3xl space-y-2 text-sm leading-6 text-muted-foreground">
        {leads ? <>
          <p>These {number(related.length)} House reports use other spellings such as GenAI and A.I. or discuss related policies such as digital replicas. A reference alone does not establish a position.</p>
          <p>Each excerpt comes from the latest report in its House archive. These leads fall outside the main search rules. We exclude them from spending and rankings pending review of the original filings and amendments.</p>
          <p className={dim}>Through {periodLabel(periods[0])} · Checked {formatDay(registrations.checkedAt)}</p>
        </> : data ? <>
          <p>These {number(data.reports.length)} semiannual reports come from lobbyists and organizations whose registrant name and Senate ID match a registrant on an AI lobbying report. Individual payments can concern any issue. They do not establish that a client made or directed a contribution.</p>
          <p>We show the latest unambiguous version, including reports with no contributions. We set aside {number(data.periods.reduce((n, p) => n + p.held, 0))} unresolved forms. Payments can also appear in campaign filings and are never added to FEC totals here.</p>
          <p className={dim}>Through {periodLabel(periods[0])} · Checked {formatDay(data.checkedAt)}</p>
        </> : <>
          <p>These {number(registrations.records.length)} registrations and amendments mention AI in the specific issues field. Each event appears separately. Registrations can describe anticipated work and do not establish that a lobbying contact occurred.</p>
          <p className={dim}>Signed since January 2025 · Checked {formatDay(registrations.checkedAt)}</p>
        </>}
      </div>
      <form action={base + "#results"} className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
        {view && <input type="hidden" name="view" value={view} />}
        <input type="search" name="q" aria-label={placeholder} placeholder={placeholder} maxLength={150} defaultValue={q}
          className={control + " col-span-2 sm:col-span-1"} />
        <select name="period" className={control} defaultValue={period} aria-label="Period">
          <option value="">All periods</option>
          {periods.map(p => <option key={p} value={p}>{periodLabel(p)}</option>)}
        </select>
        <select name="form" className={control} defaultValue={form} aria-label={leads ? "Match type" : "Form or filer"}>
          <option value="">{leads ? "All matches" : "All forms"}</option>
          {filters.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <button className="col-span-2 min-h-11 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground sm:col-span-1">Search</button>
      </form>
      <div id="results" role="status" className="flex scroll-mt-24 flex-wrap justify-between gap-3 text-sm text-muted-foreground">
        <span>{number(entries.length)} results · Page {number(page)} of {number(pages)}</span>
        {(q || form || period) && <Link href={withQuery(base, { view })} className={link}>Clear filters</Link>}
      </div>
      {entries.length === 0 && <EmptyNote>No disclosures match these filters. Try a shorter name or a different period.</EmptyNote>}
      <div className="divide-y border-y text-sm leading-6 wrap-anywhere">
        {entries.slice((page - 1) * limit, page * limit).map(r => (
          <article key={r.houseDocument} className="space-y-2 py-5">
            {"items" in r ? <Contribution report={r} query={query} /> : "variant" in r ? <RelatedReport record={r} /> : <RegistrationEvent record={r} />}
            <p className={dim}>
              <SourceLink href={"archive" in r ? r.archive : data!.periods.find(p => p.id === r.periodId)!.archive}>House ZIP</SourceLink>
              {" · "}{r.houseDocument}.xml
              {"documentUrl" in r && r.documentUrl && <> · <SourceLink href={r.documentUrl}>Original filing</SourceLink></>}
            </p>
          </article>
        ))}
      </div>
      <nav className="flex gap-6" aria-label="Disclosure pages">
        {page > 1 && <Link className={link} href={href(page - 1)}>← Previous</Link>}
        {page < pages && <Link className={link} href={href(page + 1)}>Next →</Link>}
      </nav>
    </section>
  );
}

function RelatedReport({ record: r }: { record: Lead }) {
  return <>
    <p className={dim}>{periodLabel(r.periodId)} · Signed {formatDay(r.signedLocal.slice(0, 10))} · {r.variant ? "AI spelling variant" : "Related policy"} · {r.term}</p>
    <h2 className="font-heading text-lg font-bold">{r.client}</h2>
    <p>Registrant · {r.registrant}</p>
    <blockquote className="max-w-3xl border-l-2 pl-3 text-muted-foreground">{r.excerpt}</blockquote>
  </>;
}

function RegistrationEvent({ record: r }: { record: Registration }) {
  return <>
    <p className={dim}>{r.formType === "RR" ? "Registration" : "Amendment"} · Signed {formatDay(r.signedLocal.slice(0, 10))} · Effective {r.effectiveDate}</p>
    <h2 className="font-heading text-lg font-bold">{r.client}</h2>
    <p>Registrant · {r.registrant}</p>
    <p className="max-w-3xl">{r.specificIssues}</p>
    {!!r.affiliates.length && <p>Affiliates · {r.affiliates.join(" · ")}</p>}
    {!!r.foreignEntities.length && <p>Foreign entities · {r.foreignEntities.join(" · ")}</p>}
  </>;
}

function Contribution({ report: r, query }: { report: Report; query: string }) {
  const matching = query ? r.items.filter(i => [i.payee, i.honoree, i.contributor].some(v => terms(v).includes(query))) : [];
  const show = matching.length ? matching : r.items;
  // Direct document searches expose the complete filing. Keep long rosters out of the results list.
  const items = query === r.houseDocument ? show : show.slice(0, 8);
  return <>
    <p className={dim}>{periodLabel(r.periodId)} · {r.role === "lobbyist" ? "Individual lobbyist" : "Organization"} · Signed {formatDay(r.postedLocal.slice(0, 10))}
      {r.amended && " · Amended"}</p>
    <h2 className="font-heading text-lg font-bold">{r.filer}</h2>
    {r.role === "lobbyist" && <p>Registrant · {r.registrant}</p>}
    {!!r.pacs.length && <p>Listed PACs · {r.pacs.join(" · ")}</p>}
    {r.noContributions ? <p>No contributions reported</p> : (
      <details className="rounded-md bg-muted px-3 py-2">
        <summary className="cursor-pointer font-medium">{matching.length ? matching.length + " matching lines of " : ""}{r.items.length} reported {r.items.length === 1 ? "item" : "items"}</summary>
        <ul className="divide-y">
          {items.map((item, i) => (
            <li key={i} className="py-2">
              <p className="flex flex-wrap justify-between gap-x-3 font-medium"><span>{item.payee || "Payee unspecified"}</span><span className="tabular-nums">{item.amount === null ? "Amount unavailable" : money.format(item.amount)}</span></p>
              <p className={dim}>{[item.date, item.type, item.contributor && "Contributor · " + item.contributor, item.honoree && "Recipient or honoree · " + item.honoree].filter(Boolean).join(" · ")}</p>
            </li>
          ))}
        </ul>
        {items.length < r.items.length && <Link className={link} href={withQuery(base, { view: "contributions", q: r.houseDocument }) + "#results"}>View all {r.items.length} items →</Link>}
      </details>
    )}
    {!!r.replaces.length && <p className={dim}>Replaces {r.replaces.map(doc => doc + ".xml").join(", ")}</p>}
  </>;
}

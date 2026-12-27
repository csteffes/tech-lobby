import { readFileSync } from "node:fs";
import path from "node:path";
import { Suspense } from "react";
import Link from "next/link";
import { PageHeading, SourceLink } from "@/components/ui-bits";
import { billBySlug, congressLabel, formatDay } from "@/lib/congress";
import { billSearchKey, billSearchText } from "@/lib/bill-search";
import { snapshot } from "@/lib/snapshot";
import { withQuery } from "@/lib/query";

export const metadata = {
  title: "Full legislative catalog · Lobbied",
  description: "Search the federal bill catalog, including resolutions, text review candidates and citations in AI lobbying reports.",
};

type Measure = {
  slug: string; label: string; congress: number; title: string; url: string; introduced: string;
  stage: string; hasText: boolean; summaryHit: boolean;
};
type Candidate = {
  slug: string;
  matches: { version: string; url: string; mentions: number; excerpt: string | null }[];
};
type Query = { q?: string; scope?: string; page?: string };
type Props = { searchParams: Promise<Query> };

// The full catalog stays on the server. Only one page of matches reaches a reader.
const catalog = JSON.parse(readFileSync(path.join(process.cwd(), "data/bill-catalog.json"), "utf8")) as
  { retrievedAt: string; bills: Measure[] };
const review = JSON.parse(readFileSync(path.join(process.cwd(), "data/congress-review.json"), "utf8")) as Candidate[];
const { citations } = JSON.parse(readFileSync(path.join(process.cwd(), "data/filing-measures.json"), "utf8")) as
  { citations: Record<string, string[]> };
const leads = new Map(review.map(item => [item.slug, item]));
const filings = new Map(snapshot.filings.map(f => [f.uuid, f]));
const rows = catalog.bills.sort((a, b) => (b.introduced || "").localeCompare(a.introduced || "") || a.slug.localeCompare(b.slug));
const pageSize = 25;

export default function CatalogPage(props: Props) {
  return (
    <main className="page-shell gap-5">
      <Link className="text-sm font-medium text-primary hover:underline" href="/bills">← AI bills in Congress</Link>
      <PageHeading title="Full legislative catalog" eyebrow={`${congressLabel} · Checked ${formatDay(catalog.retrievedAt)}`}>
        Search {rows.length.toLocaleString("en-US")} federal measures. A bill can appear in an AI disclosure
        for another reason. Only reviewed provisions and measures that meet our tracking rules appear in the AI directory.
      </PageHeading>
      <Suspense fallback={<p className="text-sm">Searching the catalog…</p>}>
        <CatalogResults {...props} />
      </Suspense>
      <p className="max-w-3xl border-t pt-4 text-xs leading-5 text-muted-foreground">
        The review list includes matches in summaries and XML text from any version, including language later removed.
        Check the cited version for context. Disclosure matches come from specific-issue text and exclude ambiguous references.
        A citation by itself shows neither a position nor spending on the bill.{" "}
        <SourceLink href="https://www.govinfo.gov/bulkdata/BILLSTATUS">GovInfo status files</SourceLink>
      </p>
    </main>
  );
}

async function CatalogResults({ searchParams }: Props) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim() : "";
  const scope = ["cited", "review", "pending"].find(k => k === params.scope) ?? "";
  const key = billSearchKey(q);
  const citation = /^(?:hr|s|[hs](?:j|con)?res)\d+$/.test(key);
  const needle = billSearchText(q);
  const filtered = rows.filter(row => {
    if (scope === "cited" && !citations[row.slug]?.length) return false;
    if (scope === "review" && !leads.has(row.slug)) return false;
    if (scope === "pending" && row.hasText) return false;
    if (!q) return true;
    if (citation) return row.slug.split("-").at(-1) === key;
    return billSearchText(row.title + " " + row.congress + " " + row.label).includes(needle)
      || leads.get(row.slug)?.matches.some(m => m.excerpt && billSearchText(m.excerpt).includes(needle));
  });
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(params.page)) || 1));
  const url = (page: number) => withQuery("/bills/catalog", { q, scope, page });

  return (
    <section className="max-w-4xl space-y-4">
      <form className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]" action="/bills/catalog">
        <input type="search" name="q" aria-label="Search measures" defaultValue={q} placeholder="Bill number, title or matching passage"
          className="col-span-full min-h-11 min-w-0 rounded-md border px-3 text-sm sm:col-span-1" />
        <select name="scope" aria-label="Coverage" defaultValue={scope} className="min-h-11 rounded-md border bg-background px-2 text-sm">
          <option value="">All federal measures</option>
          <option value="cited">Cited in AI disclosures</option>
          <option value="review">AI matches for review</option>
          <option value="pending">Text pending</option>
        </select>
        <button className="min-h-11 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground">Search</button>
      </form>
      <div className="flex justify-between text-sm text-muted-foreground">
        <p>{filtered.length.toLocaleString("en-US")} {filtered.length === 1 ? "measure" : "measures"}</p>
        {(q || scope) && <Link className="font-medium text-primary" href="/bills/catalog">Clear search</Link>}
      </div>
      <ul className="divide-y border-t">
        {filtered.slice((page - 1) * pageSize, page * pageSize).map(row => {
          const bill = billBySlug(row.slug);
          const lead = leads.get(row.slug);
          const match = lead?.matches.filter(m => m.excerpt).sort((a, b) => b.mentions - a.mentions)[0];
          const reports = citations[row.slug] ?? [];
          return (
            <li key={row.slug} className="space-y-2 py-4">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span className="font-semibold text-foreground">{row.label} · {row.congress}th Congress</span>
                {row.introduced && <span>Introduced {formatDay(row.introduced)}</span>}
                {!row.hasText && <span>Text pending</span>}
                {lead && <span>AI match awaiting review</span>}
              </div>
              <h2 className="font-semibold leading-snug">{row.title}</h2>
              <p className="text-sm text-muted-foreground">{row.stage}</p>
              {match && <blockquote className="border-l-2 pl-3 text-sm leading-6">
                …{match.excerpt}… <SourceLink href={match.url}>Version {match.version.toUpperCase()}</SourceLink>
              </blockquote>}
              <div className="flex flex-wrap gap-4 text-sm">
                <SourceLink href={row.url}>Congress.gov</SourceLink>
                {bill && <Link className="font-medium text-primary hover:underline" href={"/bills/" + row.slug}>AI bill profile →</Link>}
              </div>
              {!!reports.length && <details className="text-sm">
                <summary className="cursor-pointer font-medium">{reports.length} lobbying {reports.length === 1 ? "disclosure" : "disclosures"}</summary>
                <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto">
                  {reports.map(id => {
                    const filing = filings.get(id);
                    return filing && <li key={id}>
                      <SourceLink href={filing.documentUrl}>{filing.clientName} · {filing.periodId.toUpperCase()} · {filing.registrantName}</SourceLink>
                    </li>;
                  })}
                </ul>
              </details>}
            </li>
          );
        })}
      </ul>
      {pages > 1 && <nav className="flex gap-5 text-sm font-medium" aria-label="Catalog results">
        {page > 1 && <Link className="text-primary" href={url(page - 1)}>← Previous</Link>}
        <span>Page {page} of {pages}</span>
        {page < pages && <Link className="text-primary" href={url(page + 1)}>Next →</Link>}
      </nav>}
    </section>
  );
}

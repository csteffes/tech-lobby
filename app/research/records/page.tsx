import Link from "next/link";
import { Suspense } from "react";
import { PageHeading, SourceLink } from "@/components/ui-bits";
import { formatDay } from "@/lib/congress";
import { nonprofits } from "@/lib/nonprofits";
import records from "@/data/public-records.json";
import returns from "@/data/tax-returns.json";

export const metadata = {
  title: "Agency records and public filings · Lobbied",
  description: "Search AI Action Plan submissions, review White House regulatory meetings and check original nonprofit tax filings.",
};

const { submissions, meetings, comments } = records;
const sectors = [...new Set(submissions.records.map(r => r.sector))].sort();
type Params = Promise<{ q?: string; sector?: string; page?: string; reviewed?: string }>;
const link = "font-medium text-primary underline-offset-2 hover:underline";

async function Results({ searchParams }: { searchParams: Params }) {
  const fields = await searchParams;
  const q = typeof fields.q === "string" ? fields.q.trim().slice(0, 150) : "";
  const sector = sectors.find(s => s === fields.sector) ?? "";
  const reviewed = fields.reviewed === "1";
  const normalized = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const matches = submissions.records.filter(r =>
    (!sector || sector === r.sector) && (!reviewed || r.reviewed) &&
    normalized(r.name + " " + r.id).includes(normalized(q)));
  const pages = Math.max(1, Math.ceil(matches.length / 25));
  const page = Math.min(pages, Math.max(1, parseInt(fields.page ?? "", 10) || 1));
  const href = (n: number) => "?" + new URLSearchParams({ q, sector, reviewed: reviewed ? "1" : "", page: String(n) }) + "#responses";
  return <>
    <form action="/research/records#responses" className="flex flex-wrap items-center gap-3 text-sm">
      <input type="search" name="q" defaultValue={q} placeholder="Find an organization" aria-label="Organization or document" className="h-11 w-full flex-1 rounded-md border bg-background px-3 sm:min-w-56" />
      <select name="sector" aria-label="Respondent type" defaultValue={sector} className="h-11 max-w-full rounded-md border bg-background px-2">
        <option value="">All organizations</option>
        {sectors.map(s => <option key={s}>{s}</option>)}
      </select>
      <label className="inline-flex items-center gap-2"><input type="checkbox" name="reviewed" value="1" defaultChecked={reviewed} />With a reviewed position</label>
      <button className="h-11 rounded-md bg-primary px-5 font-semibold text-primary-foreground">Search</button>
      <Link href="/research/records#responses" className={link}>Reset</Link>
    </form>
    <div className="flex justify-between text-sm text-muted-foreground" role="status">
      <span>{matches.length.toLocaleString("en-US")} {matches.length === 1 ? "submission" : "submissions"}</span>
      <span>Page {page} of {pages}</span>
    </div>
    <ul className="divide-y border-y text-sm">
      {matches.slice((page-1)*25, page*25).map(r =>
        <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
          <div className="min-w-0 flex-1 basis-52">
            <a className={link + " break-words"} href={r.url}>{r.name} ↗</a>
            <p className="mt-0.5 text-xs text-muted-foreground">{r.sector} · PDF</p>
          </div>
          {r.reviewed && <Link className={link} href={"/compare?orgs=" + r.reviewed + "&sparse=1"}>Reviewed positions →</Link>}
        </li>)}
    </ul>
    {!matches.length && <p>No submissions match these filters. Try a shorter name or clear the organization type.</p>}
    <nav className="flex gap-6 text-sm" aria-label="Submission pages">
      {page > 1 && <Link className={link} href={href(page - 1)}>← Previous</Link>}
      {page < pages && <Link className={link} href={href(page + 1)}>Next 25 →</Link>}
    </nav>
  </>;
}

type CommentRecord = { id: string; url: string; date: string; docket: string; organization: string; attachments: string[] };

export default function PublicRecords({ searchParams }: { searchParams: Params }) {
  return <main className="page-shell gap-8">
    <Link href="/research" className={link + " text-sm"}>← Research</Link>
    <PageHeading title="Agency records and public filings">
      Read the original submissions, check who requested meetings and look up nonprofit returns. Each collection has its own coverage dates.
    </PageHeading>
    <nav className="flex flex-wrap gap-x-5 gap-y-3 text-sm">
      {Object.entries({ "#responses": "Submissions", "#meetings": "Regulatory meetings", "#comments": "Comments", "#returns": "Tax returns", "/research/hearings": "Testimony", "/research/disclosures": "Registrations and LD-203", "/method#sources": "Data status" }).map(([url, label]) =>
        <Link key={url} href={url} className={link}>{label}</Link>)}
    </nav>
    <section id="responses" className="max-w-4xl scroll-mt-24 space-y-4">
      <h2 className="font-heading text-2xl font-bold">U.S. AI Action Plan</h2>
      <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
        The <SourceLink href="https://www.nitrd.gov/coordination-areas/si/90-fr-9088-responses/">federal response index</SourceLink> lists {submissions.examined.toLocaleString("en-US")} submissions.
        This directory includes {submissions.records.length} organization documents. Only reviewed statements appear in Compare.
        Checked {formatDay(submissions.source.checkedAt)}.
      </p>
      <details className="text-sm leading-6 text-muted-foreground">
        <summary className="cursor-pointer font-medium text-foreground">How we resolved conflicting agency labels</summary>
        <p className="mt-2 max-w-3xl">We used the letters themselves to identify{" "}
          <SourceLink href={submissions.reviewedFiles["PhRMA-AI-RFI-2025"].url}>PhRMA</SourceLink> and{" "}
          <SourceLink href={submissions.reviewedFiles["AI-RFI-2025-1344"].url}>Wiley</SourceLink> as organizations.
          The agency index classified both letters as individual responses. Its separate PhRMA listing linked to{" "}
          <SourceLink href={submissions.reviewedFiles["Nathan-Favini-AI-RFI-2025"].url}>a copy with a cover letter</SourceLink> of{" "}
          <SourceLink href={submissions.reviewedFiles["Nate-Favini-AI-RFI-2025"].url}>Pair Team’s response</SourceLink>.
          We list that response once.</p>
      </details>
      <Suspense fallback={<p>Loading submissions…</p>}><Results searchParams={searchParams} /></Suspense>
    </section>
    <section id="meetings" className="max-w-4xl scroll-mt-24 space-y-3">
      <h2 className="font-heading text-2xl font-bold">Meetings on AI chip exports</h2>
      <p className="text-sm leading-6 text-muted-foreground">
        The Office of Information and Regulatory Affairs lists these records under <SourceLink href={meetings.source.url}>RIN {meetings.rin}</SourceLink>.
        Meeting status and client names come from the official record. A meeting alone cannot establish an outcome.
      </p>
      <ol className="divide-y border-y text-sm">
        {meetings.records.map(m => <li key={m.id} className="grid gap-2 py-4 sm:grid-cols-[9rem_1fr]">
          <div>{formatDay(m.date)}<p className="text-xs text-muted-foreground">{m.status}</p></div>
          <div className="space-y-1">
            <a href={m.url} className={link}>{m.title} ↗</a>
            <p>{m.requester || "Requester unavailable"}{m.client ? " · Client listed as " + m.client : ""}</p>
            <p className="text-xs text-muted-foreground">{m.agency} · {m.stage} · Meeting {m.id}</p>
            {m.materials.length > 0 && <div className="flex flex-wrap gap-3 pt-1 text-xs">{m.materials.map((u,i) => <a key={u} className={link} href={u}>Material {i+1} ↗</a>)}</div>}
            {m.id === "813873" && <p className="pt-1 text-xs leading-5">Related records include <SourceLink href="https://lda.gov/filings/public/filing/c9243e49-af50-42b7-9c90-3dddc9dd3765/print/">Tiber Creek’s disclosure for NVIDIA</SourceLink> and the <SourceLink href="https://www.govinfo.gov/app/details/FR-2025-01-15/2025-00636">January 2025 rule</SourceLink>.</p>}
          </div>
        </li>)}
      </ol>
    </section>
    <section id="comments" className="max-w-4xl scroll-mt-24 space-y-3 text-sm">
      <h2 className="font-heading text-2xl font-bold">Agency comments</h2>
      <p className="leading-6 text-muted-foreground">
        {comments.checkedAt && <>Checked {formatDay(comments.checkedAt)}. </>}We show submissions with an organization name in the agency record.
        We exclude personal comments and unnamed groups. A submission alone doesn’t establish support or opposition.
      </p>
      {Object.entries(comments.coverage).map(([docket, total]) => {
        const rows = (comments.records as CommentRecord[]).filter(c => c.docket === docket)
          .sort((a, b) => a.organization.localeCompare(b.organization, "en"));
        return <div key={docket} className="space-y-2 border-t py-3">
          <p><SourceLink href={"https://www.regulations.gov/docket/" + docket}>{docket}</SourceLink> · {total.toLocaleString("en-US")} comments checked</p>
          {rows.length > 0 ? <details>
            <summary className="cursor-pointer font-medium text-primary">{rows.length} comments naming organizations</summary>
            <ul className="mt-2 divide-y">{rows.map(c => <li className="flex flex-wrap justify-between gap-2 py-2" key={c.id}>
              <SourceLink href={c.url}>{c.organization}</SourceLink>
              <span className="text-muted-foreground">{formatDay(c.date)} · {c.attachments.length} {c.attachments.length === 1 ? "attachment" : "attachments"}</span>
            </li>)}</ul>
          </details> : <p className="text-muted-foreground">No comments met the organization filter. The agency can omit names from its public data.</p>}
        </div>;
      })}
      <details><summary className="cursor-pointer font-medium">Other dockets linked from federal notices</summary>
        <div className="mt-3 flex flex-wrap gap-3">{Object.keys(comments.dockets).filter(d => !(d in comments.coverage)).map(d =>
          <a key={d} href={"https://www.regulations.gov/docket/" + d} className={link}>{d} ↗</a>)}</div>
      </details>
    </section>
    <section id="returns" className="max-w-4xl scroll-mt-24 space-y-3">
      <h2 className="font-heading text-2xl font-bold">Annual nonprofit returns</h2>
      <p className="text-sm leading-6 text-muted-foreground">We checked {returns.records.length} IRS records by employer identification number and tax period. Annual returns can lag. Schedule C covers political or lobbying activities and Schedule I covers certain domestic grants. A missing schedule does not establish zero activity.</p>
      <ul className="divide-y border-y text-sm">{nonprofits.map(org => <li key={org.slug} className="flex flex-wrap justify-between gap-2 py-3">
        <Link href={"/nonprofits/" + org.slug + "#returns"} className={link}>{org.name}</Link>
        <span className="text-muted-foreground">{returns.records.filter(r => r.slug === org.slug).map(r => r.period).join(" · ")}</span>
      </li>)}</ul>
    </section>
  </main>;
}

import Link from "next/link";
import { Suspense } from "react";
import { PageHeading, SourceLink } from "@/components/ui-bits";
import { billBySlug, formatDay } from "@/lib/congress";
import source from "@/data/committee-meetings.json";

export const metadata = {
  title: "Congressional testimony · Lobbied",
  description: "Find witnesses, written statements and transcripts from selected proceedings about AI policy.",
};

type Meeting = {
  id: string;
  title: string;
  congress: number;
  chamber: string;
  type: string | null;
  status: string | null;
  date: string;
  committees: string[];
  url: string;
  bills: string[];
  witnesses: { name: string; position: string | null; organization: string | null }[];
  documents: { label: string; url: string; kind: string }[];
};

const meetings = source.meetings as Meeting[];
// These six House package filenames were checked against the pilot witness lists.
// Don't infer additional witness identities from truncated PDF filenames.
const pilotStatements = new Map([
  ["HHRG-119-SY15-Wstate-GrigoryanG-20261201.pdf", "Grigoryan"],
  ["HHRG-119-SY15-Wstate-GmezHolzhausO-20261201.pdf", "Gámez Holzhaus"],
  ["HHRG-119-SY15-Wstate-OvertonJrD-20261201.pdf", "Overton Jr."],
  ["HHRG-119-SY15-Wstate-TaoT-20261201.pdf", "Tao"],
  ["HHRG-119-ZS00-Wstate-McCarthyK-20261216.pdf", "McCarthy"],
  ["HHRG-119-ZS00-Wstate-SullivanJ-20261216.pdf", "Sullivan"],
]);
type Props = { searchParams: Promise<{ q?: string; material?: string }> };

export default function HearingsPage(props: Props) {
  return (
    <main className="page-shell gap-6">
      <Link className="text-sm font-medium text-primary hover:underline" href="/research">← Research</Link>
      <PageHeading title="Congressional testimony"
        eyebrow={`${source.coverage === "pilot" ? "House pilot" : "Committee records"} · Checked ${formatDay(source.checkedAt)}`}>
        Search selected committee records by witness, organization or topic. A listed affiliation alone
        doesn’t establish whom a witness represented.
      </PageHeading>
      <Suspense fallback={<p className="text-sm">Loading hearings…</p>}>
        <Meetings {...props} />
      </Suspense>
      <p className="max-w-3xl border-t pt-4 text-xs leading-5 text-muted-foreground">
        {source.coverage === "pilot" ? "This pilot covers two House hearings. " :
          source.pending === 0 ?
          `We checked details for all ${source.indexed.toLocaleString("en-US")} indexed committee events. This selection includes hearings and other meetings with relevant titles or links to tracked bills. ` :
          `We indexed ${source.indexed.toLocaleString("en-US")} events. Details for ${source.pending.toLocaleString("en-US")} still need a check. `}
        Listings and documents come from <SourceLink href="https://www.congress.gov/committee-schedule">Congress.gov</SourceLink> and
        the <SourceLink href="https://docs.house.gov/Committee/Calendar/ByWeek.aspx">House Committee Repository</SourceLink>.
        A written statement can differ from the remarks delivered at a hearing.
      </p>
    </main>
  );
}

async function Meetings({ searchParams }: Props) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim() : "";
  const material = params.material === "statement" || params.material === "transcript" ? params.material : "";
  const normalize = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  const matches = meetings.filter(meeting => {
    if (material && !meeting.documents.some(doc => doc.kind === material)) return false;
    const text = [meeting.title, meeting.chamber, ...meeting.committees, ...meeting.bills,
      ...meeting.witnesses.flatMap(w => [w.name, w.position, w.organization])].join(" ");
    return normalize(text).includes(normalize(q));
  });

  return (
    <section className="max-w-4xl space-y-3">
      <form className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]" action="/research/hearings">
        <input name="q" aria-label="Witness, organization or topic" type="search" defaultValue={q}
          placeholder="Witness, organization or topic" className="col-span-full min-h-11 min-w-0 rounded-md border px-3 text-sm sm:col-span-1" />
        <select name="material" aria-label="Available material" defaultValue={material}
          className="min-h-11 min-w-0 rounded-md border bg-background px-2 text-sm">
          <option value="">All meetings</option>
          <option value="statement">With written testimony</option>
          <option value="transcript">With transcripts</option>
        </select>
        <button className="min-h-11 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground">Search</button>
      </form>
      <div className="flex justify-between text-sm text-muted-foreground">
        <p>{matches.length} of {meetings.length} selected events</p>
        {(q || material) && <Link className="font-medium text-primary" href="/research/hearings">Clear search</Link>}
      </div>
      <div className="divide-y border-t">
        {matches.map(meeting => (
          <article key={meeting.id} id={meeting.id} className="scroll-mt-20 space-y-3 py-5">
            <p className="text-xs font-semibold text-muted-foreground">
              {meeting.chamber === "NoChamber" ? "Chamber unspecified" : meeting.chamber} · {meeting.congress}th Congress · {meeting.date ? formatDay(meeting.date) : "Date pending"}
              {meeting.type ? " · " + meeting.type : ""}
              {meeting.status && /cancel|postpon/i.test(meeting.status) ? " · " + meeting.status : ""}
            </p>
            <h2 className="font-heading text-xl font-bold leading-snug">{meeting.title}</h2>
            <ul className="grid gap-3 sm:grid-cols-2">
              {meeting.witnesses.map((w, index) => (
                <li key={w.name + index} className="text-sm">
                  <strong className="font-medium">{w.name}</strong>
                  <p className="text-muted-foreground">{[w.position, w.organization].filter(Boolean).join(" · ")}</p>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
              <SourceLink href={meeting.url}>Committee record</SourceLink>
              {meeting.bills.map(slug => {
                const bill = billBySlug(slug);
                return bill && <Link key={slug} className="font-medium text-primary" href={"/bills/" + slug}>{bill.label}</Link>;
              })}
              {meeting.documents.filter(doc => doc.kind === "transcript").map(doc =>
                <SourceLink key={doc.url} href={doc.url}>Transcript</SourceLink>)}
            </div>
            {meeting.documents.some(doc => doc.kind === "statement") && (
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2 rounded-md bg-muted px-3 py-2.5 text-sm">
                <span className="font-semibold">Written statements</span>
                {meeting.documents.filter(doc => doc.kind === "statement").map((doc, index) => {
                  const name = pilotStatements.get(doc.url.split("/").at(-1) ?? "");
                  return <SourceLink key={doc.url} href={doc.url}>{name || "Statement " + (index + 1)}</SourceLink>;
                })}
              </div>
            )}
          </article>
        ))}
        {!matches.length && <p className="py-5 text-sm">No matches in this selection.</p>}
      </div>
    </section>
  );
}

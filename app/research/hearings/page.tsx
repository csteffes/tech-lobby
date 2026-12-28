import Link from "next/link";
import { Suspense } from "react";
import { PageHeading, SourceLink } from "@/components/ui-bits";
import { billBySlug, formatDay } from "@/lib/congress";
import source from "@/data/committee-meetings.json";
import supplement from "@/data/committee-witnesses.json";
import publications from "@/data/printed-hearings.json";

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
  program?: string;
  witnesses: { name: string; position: string | null; organization: string | null; url?: string | null }[];
  documents: { label: string; url: string; kind: string }[];
};

const panels = new Map(supplement.panels.map(panel => [panel.id, panel]));
const meetings: Meeting[] = (source.meetings as Meeting[]).map(event => {
  const panel = panels.get(event.id);
  if (!panel || event.witnesses.length || panel.date !== event.date || !event.committees.includes(panel.committee)) return event;
  return { ...event, program: panel.source, witnesses: panel.witnesses };
});
const meetingIds = new Set(meetings.map(m => m.id));

function chamberLabel(chamber: string) {
  return chamber === "NoChamber" ? "Chamber unspecified" : chamber;
}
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
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium text-primary">
        <Link href="/research/hearings">{meetings.length} selected committee events</Link>
        <Link href="/research/hearings?material=published">{publications.volumes.length} published hearing volumes →</Link>
      </div>
      <Suspense fallback={<p className="text-sm">Loading hearings…</p>}>
        <Meetings {...props} />
      </Suspense>
      <p className="max-w-3xl border-t pt-4 text-xs leading-5 text-muted-foreground">
        {source.coverage === "pilot" ? "This pilot covers two House hearings. " :
          source.pending === 0 ?
          `We checked details for all ${source.indexed.toLocaleString("en-US")} indexed committee events. This selection includes hearings and other meetings with relevant titles or links to tracked bills. ` :
          `We indexed ${source.indexed.toLocaleString("en-US")} events. Details for ${source.pending.toLocaleString("en-US")} still need a check. `}
        Listings and documents come from <SourceLink href="https://www.congress.gov/committee-schedule">Congress.gov</SourceLink>,
        the <SourceLink href="https://docs.house.gov/Committee/Calendar/ByWeek.aspx">House Committee Repository</SourceLink>
        {" "}and committee programs. We checked supplemental witness lists
        on {formatDay(supplement.reviewedAt)}. They cover nonmember witnesses listed by the committees.
        A written statement can differ from the remarks delivered at a hearing. An event can have multiple listings
        or be canceled. Witness lists reflect what the committee supplied.
      </p>
    </main>
  );
}

async function Meetings({ searchParams }: Props) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim() : "";
  const material = params.material === "statement" || params.material === "transcript" || params.material === "published" ? params.material : "";
  const normalize = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  const published = material === "published";
  const volumes = published ? publications.volumes.filter(v =>
    normalize([v.title, v.jacket, v.chamber, ...v.committees].join(" ")).includes(normalize(q))) : [];
  const matches = published ? [] : meetings.filter(meeting => {
    if (material && !meeting.documents.some(doc => doc.kind === material)
      && !(material === "statement" && meeting.witnesses.some(w => w.url))) return false;
    const text = [meeting.title, meeting.chamber, ...meeting.committees, ...meeting.bills,
      ...meeting.witnesses.flatMap(w => [w.name, w.position, w.organization])].join(" ");
    return normalize(text).includes(normalize(q));
  });

  return (
    <section className="max-w-4xl space-y-3">
      <form className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]" action="/research/hearings">
        <input name="q" aria-label="Search committee events and hearing volumes" type="search" defaultValue={q}
          placeholder={published ? "Title, committee or jacket number" : "Witness, organization or topic"} className="col-span-full min-h-11 min-w-0 rounded-md border px-3 text-sm sm:col-span-1" />
        <select name="material" aria-label="Available material" defaultValue={material}
          className="min-h-11 min-w-0 rounded-md border bg-background px-2 text-sm">
          <option value="">All meetings</option>
          <option value="statement">With written testimony</option>
          <option value="transcript">With transcripts</option>
          <option value="published">Published hearing volumes</option>
        </select>
        <button className="min-h-11 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground">Search</button>
      </form>
      <div className="flex justify-between text-sm text-muted-foreground">
        {published ? <p>{volumes.length} of {publications.volumes.length} selected volumes</p> :
          <p>{matches.length} of {meetings.length} selected events</p>}
        {(q || material) && <Link className="font-medium text-primary" href="/research/hearings">Clear search</Link>}
      </div>
      <div className="divide-y border-t">
        {published && <p className="py-4 text-sm leading-6 text-muted-foreground">
          We checked {publications.indexed.toLocaleString("en-US")} distinct Congress.gov records on {formatDay(publications.checkedAt)}.
          {" "}{publications.incomplete.length} lacked a title or accessible file link.
          {" "}<SourceLink href="https://www.govinfo.gov/help/chrg">Published hearings</SourceLink> can appear months after an event.
          We select relevant titles and publications linked to selected events. We check links against the
          event date and title or review the original documents. An event can have more than one publication.
          Dates below are hearing dates.
        </p>}
        {volumes.map(v => (
          <article id={"volume-" + v.id} key={v.id} className="scroll-mt-20 space-y-2 py-5">
            <p className="text-xs font-semibold text-muted-foreground">
              {chamberLabel(v.chamber)} · {v.congress}th Congress · {v.id === "119-house-1" ? "Jacket 64103 · Addendum 1" : "Jacket " + v.jacket}
              {v.dates.length > 0 && " · " + v.dates.map(d => formatDay(d)).join(", ")}
            </p>
            <h2 className="font-heading text-lg font-bold leading-snug">{v.title}</h2>
            <p className="text-sm text-muted-foreground">{v.committees.join(" · ")}</p>
            {v.note && <p className="text-sm">{v.note}</p>}
            <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
              {v.text && <SourceLink href={v.text}>Read hearing</SourceLink>}
              {v.pdf && <SourceLink href={v.pdf}>Hearing PDF</SourceLink>}
              {v.committeeSource && <SourceLink href={v.committeeSource}>Committee notice</SourceLink>}
              {v.meeting && meetingIds.has(v.meeting) &&
                <Link className="font-medium text-primary" href={"/research/hearings#" + v.meeting}>Committee event</Link>}
            </div>
          </article>
        ))}
        {matches.map(meeting => (
          <article key={meeting.id} id={meeting.id} className="scroll-mt-20 space-y-3 py-5">
            <p className="text-xs font-semibold text-muted-foreground">
              {chamberLabel(meeting.chamber)} · {meeting.congress}th Congress · {meeting.date ? formatDay(meeting.date) : "Date pending"}
              {meeting.type ? " · " + meeting.type : ""}
              {meeting.status && /cancel|postpon/i.test(meeting.status) ? " · " + meeting.status : ""}
            </p>
            <h2 className="font-heading text-xl font-bold leading-snug">{meeting.title}</h2>
            {meeting.id === "119-house-118819" && <p className="text-sm text-muted-foreground">
              Kevin Frazier’s statement cover says 2025. The House calendar and published record both date the hearing to January 14, 2026.
            </p>}
            <ul className="grid gap-3 sm:grid-cols-2">
              {meeting.witnesses.map((w, index) => (
                <li key={w.name + index} className="text-sm">
                  <strong className="font-medium">{w.name}</strong>
                  <p className="text-muted-foreground">{[w.position, w.organization].filter(Boolean).join(" · ")}</p>
                  {w.url && <SourceLink href={w.url}>Written statement</SourceLink>}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
              <SourceLink href={meeting.url}>Committee record</SourceLink>
              {meeting.program && <SourceLink href={meeting.program}>Committee program</SourceLink>}
              {publications.volumes.filter(v => v.meeting === meeting.id).map(v =>
                <Link key={v.id} className="font-medium text-primary"
                  href={"/research/hearings?material=published#volume-" + v.id}>{v.id === "119-house-1" ? "Addendum · 64103" : "Published hearing · " + v.jacket}</Link>)}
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
        {!matches.length && !volumes.length && <p className="py-5 text-sm">No matches in this selection.</p>}
      </div>
    </section>
  );
}

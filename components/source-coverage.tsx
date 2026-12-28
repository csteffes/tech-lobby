import Link from "next/link";
import release from "@/data/release.json";
import lda from "@/data/lda-coverage.json";
import congress from "@/data/congress-sources.json";
import fec from "@/data/fec-coverage.json";
import { formatDay } from "@/lib/congress";

function cadence(group: string, name: string) {
  if (group === "annual" || name === "PAC discovery") return "Monthly";
  if (["states", "profiles", "election", "quotes"].includes(group)) return "Weekly";
  return "Daily";
}

export function SourceCoverage() {
  const jobs = release.jobs as Record<string, { status?: string }>;
  const archived = (lda.periods as { id: string, fallback?: string, checkedAt?: string }[]).filter(r => r.fallback);
  return <section id="sources" className="max-w-3xl scroll-mt-24 space-y-3 text-sm">
    <h2 className="font-heading text-xl font-bold">Data coverage</h2>
    <p className="leading-6 text-muted-foreground">
      Release <a className="font-mono text-primary" href="/release.json">{release.id}</a> assembled {formatDay(release.assembledAt.slice(0,10))} UTC.
      A check date tells you when we inspected a source. The reporting period can end earlier.
      Quarterly spending runs through {release.through.replace("-q", " Q")}.
    </p>
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b"><tr><th className="py-2">Source</th><th>Coverage</th><th className="text-right">Checked</th></tr></thead>
        <tbody className="divide-y">{release.sources.map(r => <tr key={r.name}>
          <th scope="row" className="py-2 pr-2 font-medium">{r.name}
            <span className="block text-xs font-normal text-muted-foreground">{cadence(r.group, r.name)}</span>
            {jobs[r.group]?.status === "stale" && <span className="block text-xs">Last refresh failed</span>}
            {jobs[r.group]?.status === "key required" && r.checked && <span className="block text-xs">Automatic updates awaiting access</span>}</th>
          <td className="py-2 pr-2 text-muted-foreground">{r.checked ? r.count.toLocaleString("en-US") + " " + r.unit : "Awaiting access"}</td>
          <td className="text-right tabular-nums">{r.checked ? formatDay(r.checked.slice(0,10)) : "Pending"}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className="space-y-2 leading-6 text-muted-foreground">
      <p>Committee calendars update daily. For gaps in the federal index, we reviewed
        {" "}{release.editorial.committeeWitnesses.count} nonmember witness listings in committee programs
        on {formatDay(release.editorial.committeeWitnesses.reviewed)}. We check hearing links weekly and review
        these supplemental listings quarterly.</p>
      {archived.map(r => <p key={r.id} className="border-l-2 border-primary pl-3">
        The House no longer lists the {r.id.replace("-q", " Q")} archive.
        We used the copy verified on {formatDay(r.checkedAt ?? lda.checkedAt)} and checked it against its published checksum.
        Quarterly coverage shows the oldest archive check.
      </p>)}
      <p>We checked new and amended filings posted to LDA.gov from {formatDay(lda.apiWindow.firstPostingDate)} through {formatDay(lda.apiWindow.through)}.
        We review <Link className="text-primary underline" href="/research/disclosures?view=related">additional terms separately</Link> to keep the rankings comparable.</p>
      <p>Federal Register inventory through {formatDay(congress.register.through)}.
        The bill catalog covers {congress.status.measures.toLocaleString("en-US")} measures. The tracked collection is a subset.
        Committee coverage is {fec.periodicSource === "verified archive" ? "based on the archived FEC reports linked from Money" : "shown for each committee on Money"}.
        The nonprofit election pilot is updated separately. The California pilot monitors changes to state files. Federal totals exclude state lobbying.</p>
      <p>Current profiles require a match between the chamber directories and the congressional member list.
        We check committee events and printed hearings separately. Some events have several listings,
        and a printed volume can appear months later.</p>
      <p>We check sources on the schedule above. People review new identities, funding relationships,
        policy positions and bill text matches before including them in editorial collections.
        Campaign finance checks include weekly transaction files and daily committee reports.</p>
      <p>The {release.editorial.nonprofitGifts.count} nonprofit funding disclosures were last reviewed
        on {formatDay(release.editorial.nonprofitGifts.reviewed)}. Only the Gates commitments are reconciled
        against an automatic grant feed. The other disclosures need editorial review.</p>
      <p>We verified quotations individually. {release.heldQuotes === 1 ? "One passage awaits evidence." : `${release.heldQuotes} passages await evidence.`}
        {release.unreachable > 0 && " " + release.unreachable + " previously verified citations were unreachable at the last check."}</p>
      <details>
        <summary className="cursor-pointer font-medium text-foreground">Quarterly report reconciliation</summary>
        <ul className="my-2 space-y-2">{lda.periods.map(r =>
          <li key={r.id}>{archived.some(a => a.id === r.id)
            ? r.id.toUpperCase() + " House XML (verified copy)"
            : <a className="text-primary" href={r.archive}>{r.id.toUpperCase()} House XML ↗</a>} · {r.forms.toLocaleString("en-US")} forms · {r.published.toLocaleString("en-US")} matching reports · {r.held} pending</li>)}</ul>
        <p>{lda.citation}</p>
      </details>
    </div>
    <div className="flex flex-wrap gap-4 font-medium text-primary">
      <Link href="/research/records">Agency records and IRS returns →</Link>
      <Link href="/research/disclosures">Registrations and contributions →</Link>
      <Link href="/research/states">State AI bills →</Link>
      <Link href="/research/hearings">Testimony →</Link>
    </div>
  </section>;
}

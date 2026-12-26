import Link from "next/link";
import { OrgLink } from "@/components/org-link";
import { PageHeading, Pill, Stat } from "@/components/ui-bits";
import { evidence, issueName, outcomeLabel, stageLabel } from "@/lib/evidence";

export const metadata = {
  title: "Policy objectives and outcomes · Congress Tracker",
  description: "Specific policy changes technology organizations asked for, and what the legislative or regulatory record shows happened.",
};

export default function ObjectivesPage() {
  const items = [...evidence.objectives].sort((a, b) => b.date.localeCompare(a.date));
  const decided = items.filter((o) => o.textOutcome === "adopted" || o.textOutcome === "partial" || o.textOutcome === "rejected");
  const adopted = items.filter((o) => o.textOutcome === "adopted" || o.textOutcome === "partial").length;

  return (
    <main className="page-shell gap-6">
      <PageHeading eyebrow="What they asked for" title="Policy objectives and outcomes">
        Each entry is a specific change an organization asked for in a public document, the vehicle it was aimed at,
        and what the text or the decision shows afterward. Adoption means the requested change appears in the later
        text. It does not mean the organization caused it.
      </PageHeading>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Documented requests" value={items.length} note="Curated from primary sources" />
        <Stat label="Decided" value={decided.length} note="Adopted, partly adopted or not adopted" />
        <Stat label="Adopted or partly adopted" value={adopted} note={`of ${decided.length} decided requests`} />
        <Stat label="Still pending or unknown" value={items.length - decided.length} />
      </section>

      <p className="max-w-3xl text-xs leading-5 text-muted-foreground">
        This is a sample of requests that left a public record, not a complete list of what any organization asked
        for. Requests made only in private meetings are not visible here. Rates computed from this sample describe
        the sample.
      </p>

      <ul className="divide-y rounded-xl border">
        {items.map((o) => (
          <li key={o.id} className="space-y-1.5 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={o.textOutcome === "adopted" ? "good" : o.textOutcome === "rejected" ? "bad" : "neutral"}>{outcomeLabel(o.textOutcome)}</Pill>
              <Pill>{stageLabel(o.stage)}</Pill>
              <span className="text-xs text-muted-foreground">{o.date}</span>
              <span className="text-xs text-muted-foreground">{issueName(o.issue)}</span>
            </div>
            <Link href={`/objectives/${o.id}`} className="block text-sm font-semibold underline-offset-2 hover:underline">
              {o.request}
            </Link>
            <p className="text-sm text-muted-foreground">
              <OrgLink slug={o.entity} /> · {o.vehicle}
            </p>
          </li>
        ))}
      </ul>
    </main>
  );
}

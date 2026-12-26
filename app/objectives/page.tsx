import { RequestRow } from "@/components/request-result";
import { PageHeading, Stat } from "@/components/ui-bits";
import { evidence } from "@/lib/evidence";

export const metadata = {
  title: "Policy objectives and outcomes · Lobbied",
  description: "Specific policy changes technology organizations asked for, and what the legislative or regulatory record shows happened.",
};

export default function ObjectivesPage() {
  const items = [...evidence.objectives].sort((a, b) => b.date.localeCompare(a.date));
  const decided = items.filter((o) => o.textOutcome === "adopted" || o.textOutcome === "partial" || o.textOutcome === "rejected");
  const adopted = items.filter((o) => o.textOutcome === "adopted" || o.textOutcome === "partial").length;

  return (
    <main className="page-shell gap-6">
      <PageHeading eyebrow="What they asked for" title="Policy objectives and outcomes">
        Compare public requests with the wording and status of each proposal. A match in the text alone
        cannot establish who influenced it.
      </PageHeading>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Documented requests" value={items.length} note="Public statements and reports" />
        <Stat label="Decided" value={decided.length} note="Adopted, partly adopted or not adopted" />
        <Stat label="Adopted or partly adopted" value={adopted} note={`of ${decided.length} decided requests`} />
        <Stat label="Still pending or unknown" value={items.length - decided.length} />
      </section>

      <p className="max-w-3xl text-xs leading-5 text-muted-foreground">
        These counts cover only documented public requests. Private negotiations may be missing.
      </p>

      <ul className="divide-y border-y">
        {items.map((o) => <RequestRow key={o.id} request={o} />)}
      </ul>
    </main>
  );
}

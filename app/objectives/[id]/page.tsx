import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { OrgLink } from "@/components/org-link";
import { Quote, Sources } from "@/components/sources";
import { PageHeading, Pill, TextDiff } from "@/components/ui-bits";
import { evidence, issueName, outcomeLabel, stageLabel } from "@/lib/evidence";
import { LoadingState } from "@/components/loading-state";

export function generateStaticParams() {
  return evidence.objectives.map((o) => ({ id: o.id }));
}

async function ObjectivePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const o = evidence.objectives.find((item) => item.id === id);
  if (!o) notFound();

  return (
    <main className="page-shell gap-6">
      <Link href="/objectives" className="text-sm text-muted-foreground hover:text-foreground">
        ← All objectives
      </Link>
      <PageHeading eyebrow={`${issueName(o.issue)} · ${o.date}`} title={o.request}>
        <OrgLink slug={o.entity} className="font-semibold text-foreground underline-offset-2 hover:underline" /> asked for this in
        connection with {o.vehicle}.
      </PageHeading>

      <div className="flex flex-wrap gap-2">
        <Pill tone={o.textOutcome === "adopted" ? "good" : o.textOutcome === "rejected" ? "bad" : "neutral"}>{outcomeLabel(o.textOutcome)}</Pill>
        <Pill>Vehicle: {stageLabel(o.stage)}</Pill>
      </div>

      <section className="max-w-3xl space-y-2">
        <h2 className="font-heading text-xl font-extrabold">The request</h2>
        <Quote text={o.requestQuote} />
        {o.recipients.length ? <p className="text-sm text-muted-foreground">Addressed to: {o.recipients.join(", ")}</p> : null}
        {o.supporters.length ? (
          <p className="text-sm text-muted-foreground">
            Also documented as supporting: {o.supporters.map((s, i) => (
              <span key={s}>
                {i ? ", " : ""}
                <OrgLink slug={s} />
              </span>
            ))}
          </p>
        ) : null}
        {o.opponents.length ? (
          <p className="text-sm text-muted-foreground">
            Documented as opposing: {o.opponents.map((s, i) => (
              <span key={s}>
                {i ? ", " : ""}
                <OrgLink slug={s} />
              </span>
            ))}
          </p>
        ) : null}
      </section>

      {o.originalText && o.finalText ? (
        <section className="max-w-3xl space-y-2">
          <h2 className="font-heading text-xl font-extrabold">Text before and after</h2>
          <TextDiff before={o.originalText} after={o.finalText} />
        </section>
      ) : null}

      {o.amendments.length ? (
        <section className="max-w-3xl space-y-2">
          <h2 className="font-heading text-xl font-extrabold">Amendments</h2>
          <ul className="space-y-1 text-sm">
            {o.amendments.map((a, i) => (
              <li key={i}>
                <span className="text-muted-foreground">{a.date}</span> {a.text}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="max-w-3xl space-y-2">
        <h2 className="font-heading text-xl font-extrabold">What the record shows</h2>
        <p className="text-sm leading-6">{o.outcomeSummary}</p>
        <p className="text-sm leading-6 text-muted-foreground">{o.causation}</p>
        <Sources sources={o.sources} />
      </section>
    </main>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<LoadingState label="Loading…" />}>
      <ObjectivePage params={params} />
    </Suspense>
  );
}

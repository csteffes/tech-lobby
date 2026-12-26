import { researchMetadata } from "@/lib/research-card";
import { formatDateShort } from "@/lib/format";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Sources } from "@/components/sources";
import { PageHeading, Pill } from "@/components/ui-bits";
import { evidence } from "@/lib/evidence";
import { LoadingState } from "@/components/loading-state";

export function generateStaticParams() {
  return evidence.burdens.map((b) => ({ id: b.id }));
}

async function BurdenPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = evidence.burdens.find((item) => item.id === id);
  if (!b) notFound();

  return (
    <main className="page-shell gap-6">
      <Link href="/burdens" className="text-sm text-muted-foreground hover:text-foreground">
        ← All bills
      </Link>
      <PageHeading eyebrow={`${b.jurisdiction} · ${formatDateShort(b.date)}`} title={b.bill}>
        {b.status}
      </PageHeading>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1 rounded-xl border p-4">
          <h2 className="text-sm font-semibold">Stated purpose</h2>
          <p className="text-sm leading-6 text-muted-foreground">{b.purpose}</p>
        </div>
        <div className="space-y-1 rounded-xl border p-4">
          <h2 className="text-sm font-semibold">Penalties</h2>
          <p className="text-sm leading-6 text-muted-foreground">{b.penalties || "None stated in the sources reviewed."}</p>
        </div>
        <div className="space-y-1 rounded-xl border p-4">
          <h2 className="text-sm font-semibold">Who is covered</h2>
          <p className="text-sm leading-6 text-muted-foreground">{b.covered}</p>
        </div>
        <div className="space-y-1 rounded-xl border p-4">
          <h2 className="text-sm font-semibold">Who is exempt</h2>
          <p className="text-sm leading-6 text-muted-foreground">{b.exempt}</p>
        </div>
      </section>

      {b.thresholds.length ? (
        <section className="space-y-2">
          <h2 className="font-heading text-xl font-extrabold">Thresholds in the text</h2>
          <ul className="divide-y rounded-xl border">
            {b.thresholds.map((t, i) => (
              <li key={i} className="space-y-1 px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Pill>{t.type}</Pill>
                  <span className="text-sm font-medium">{t.value}</span>
                </div>
                {t.quote ? <p className="text-sm leading-6 text-muted-foreground">&ldquo;{t.quote}&rdquo;</p> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {b.requirements.length ? (
        <section className="space-y-2">
          <h2 className="font-heading text-xl font-extrabold">What compliance requires</h2>
          <ul className="space-y-2">
            {b.requirements.map((r, i) => (
              <li key={i} className="text-sm leading-6">
                {r.text}
                {r.quote ? <span className="block text-muted-foreground">&ldquo;{r.quote}&rdquo;</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="space-y-1">
        <h2 className="font-heading text-xl font-extrabold">Cost</h2>
        <p className="text-sm leading-6 text-muted-foreground">
          {b.costEstimate ?? "No published compliance-cost estimate was found for this bill. None is estimated here."}
        </p>
      </section>

      <section className="grid gap-3 md:grid-cols-2">
        {(
          [
            ["Startups", b.effects.startups],
            ["Open-source developers", b.effects.openSource],
            ["Frontier labs", b.effects.frontierLabs],
            ["Established companies", b.effects.incumbents],
          ] as const
        ).map(([label, text]) => (
          <div key={label} className="rounded-xl border p-4">
            <h3 className="text-sm font-semibold">{label}</h3>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">{text}</p>
          </div>
        ))}
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2 rounded-xl border p-4">
          <h2 className="text-sm font-semibold">Evidence consistent with rules favoring incumbents</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm leading-6 text-muted-foreground">
            {b.caseFor.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </div>
        <div className="space-y-2 rounded-xl border p-4">
          <h2 className="text-sm font-semibold">Evidence against that reading, and the stated objectives</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm leading-6 text-muted-foreground">
            {b.caseAgainst.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <h2 className="font-heading text-lg font-extrabold">Supported</h2>
          {b.supporters.map((s, i) => (
            <div key={i} className="text-sm">
              <span className="font-medium">{s.name}</span> <span className="text-muted-foreground">{s.provision}</span>
              <Sources sources={[s.source]} />
            </div>
          ))}
        </div>
        <div className="space-y-2">
          <h2 className="font-heading text-lg font-extrabold">Opposed</h2>
          {b.opponents.map((s, i) => (
            <div key={i} className="text-sm">
              <span className="font-medium">{s.name}</span> <span className="text-muted-foreground">{s.provision}</span>
              <Sources sources={[s.source]} />
            </div>
          ))}
        </div>
      </section>

      <Sources sources={b.sources} />
    </main>
  );
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return researchMetadata("burdens", (await params).id);
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<LoadingState label="Loading…" />}>
      <BurdenPage params={params} />
    </Suspense>
  );
}

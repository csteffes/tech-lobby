import { researchMetadata } from "@/lib/research-card";
import { formatDateShort } from "@/lib/format";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { FollowButton } from "@/components/follow-button";
import { OrgLink } from "@/components/org-link";
import { Sources } from "@/components/sources";
import { PageHeading, Pill } from "@/components/ui-bits";
import { evidence, issueName } from "@/lib/evidence";
import { LoadingState } from "@/components/loading-state";

export function generateStaticParams() {
  return evidence.provisions.map((p) => ({ id: p.id }));
}

async function ProvisionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = evidence.provisions.find((item) => item.id === id);
  if (!p) notFound();
  const steps = [...p.steps].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <main className="page-shell gap-6">
      <Link href="/provisions" className="text-sm text-muted-foreground hover:text-foreground">
        ← All provisions
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeading eyebrow={issueName(p.issue)} title={p.name}>
          {p.summary}
        </PageHeading>
        <FollowButton kind="provision" slug={p.id} name={p.name} />
      </div>
      <Pill tone={p.status === "law" ? "good" : "info"}>{p.status}</Pill>

      <ol className="relative space-y-4 border-l pl-5">
        {steps.map((step, i) => (
          <li key={i} className="space-y-1.5">
            <span className="absolute -left-[5px] mt-1.5 size-2.5 rounded-full bg-foreground" aria-hidden />
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">{formatDateShort(step.date)}</span>
              <Pill>{step.kind}</Pill>
              <span className="text-sm font-semibold">{step.vehicle}</span>
              <span className="text-xs text-muted-foreground">{step.jurisdiction}</span>
            </div>
            <p className="text-sm leading-6">{step.text}</p>
            {step.excerpt ? <blockquote className="border-l-2 pl-3 text-sm leading-6 text-muted-foreground">{step.excerpt}</blockquote> : null}
            <Sources sources={step.sources} />
          </li>
        ))}
      </ol>

      {p.supporters.length || p.opponents.length ? (
        <section className="grid gap-4 md:grid-cols-2">
          <div>
            <h2 className="font-heading text-lg font-extrabold">Documented supporters</h2>
            <p className="text-sm text-muted-foreground">
              {p.supporters.map((s, i) => (
                <span key={s}>
                  {i ? ", " : ""}
                  <OrgLink slug={s} />
                </span>
              ))}
            </p>
          </div>
          <div>
            <h2 className="font-heading text-lg font-extrabold">Documented opponents</h2>
            <p className="text-sm text-muted-foreground">
              {p.opponents.map((s, i) => (
                <span key={s}>
                  {i ? ", " : ""}
                  <OrgLink slug={s} />
                </span>
              ))}
            </p>
          </div>
        </section>
      ) : null}
    </main>
  );
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return researchMetadata("provisions", (await params).id);
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<LoadingState label="Loading…" />}>
      <ProvisionPage params={params} />
    </Suspense>
  );
}

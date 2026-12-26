import { researchMetadata } from "@/lib/research-card";
import { formatDateShort } from "@/lib/format";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { OrgLink } from "@/components/org-link";
import { Quote, Sources } from "@/components/sources";
import { RequestResult } from "@/components/request-result";
import { objectivePassages } from "@/lib/policy-passages";
import { PageHeading, SourceLink, TextDiff } from "@/components/ui-bits";
import { directoryFilters, type DirectoryParams } from "@/lib/directory";
import { withQuery } from "@/lib/query";
import { companySlugForEntity, evidence, issueName, orgName } from "@/lib/evidence";
import { LoadingState } from "@/components/loading-state";

export function generateStaticParams() {
  return evidence.objectives.map((o) => ({ id: o.id }));
}

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<DirectoryParams & { tab?: string }>;
};

async function ObjectivePage({ params, searchParams }: Props) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const o = evidence.objectives.find((item) => item.id === id);
  if (!o) notFound();
  const { before, after } = objectivePassages(o);
  const slug = companySlugForEntity(o.entity);
  const supporters = o.supporters.filter((entity) => entity !== o.entity);
  const profile = slug && query.period ? withQuery(`/companies/${slug}`, {
    ...directoryFilters(query), tab: query.tab === "positions" ? "positions" : undefined,
  }) : null;

  return (
    <main className="page-shell gap-6 [overflow-wrap:anywhere]">
      <Link href="/objectives" className="text-sm text-muted-foreground hover:text-foreground">
        ← All objectives
      </Link>
      <PageHeading eyebrow={issueName(o.issue)} title={o.vehicle}>
        {profile ? (
          <Link href={profile} className="font-semibold text-primary hover:underline">{orgName(o.entity)}</Link>
        ) : (
          <OrgLink slug={o.entity} className="font-semibold text-foreground underline-offset-2 hover:underline" />
        )}
        {" · "}{formatDateShort(o.date)}
        {o.sources[0] ? <> · <SourceLink href={o.sources[0].url}>Request source</SourceLink></> : null}
      </PageHeading>

      <section className="grid gap-5 border-y py-5 md:grid-cols-[1fr_12rem]">
        <div className="max-w-3xl space-y-2">
          <h2 className="font-heading text-xl font-semibold">What they asked for</h2>
          <p className="leading-7">{o.request}</p>
          <Quote text={o.requestQuote} />
        </div>
        <RequestResult request={o} />
      </section>

      <section className="max-w-3xl space-y-2">
        <h2 className="font-heading text-xl font-semibold">What happened</h2>
        <p className="text-sm leading-6">{o.outcomeSummary}</p>
        <p className="text-sm leading-6 text-muted-foreground">{o.causation}</p>
      </section>

      {o.originalText || o.finalText ? (
        <section className="space-y-3">
          <h2 className="font-heading text-xl font-semibold">Policy text</h2>
          {o.originalText && o.finalText ? (
            <TextDiff before={before} after={after} />
          ) : (
            <div className="max-w-3xl space-y-2">
              <p className="text-sm font-medium">{o.originalText ? "Original text" : "Later text"}</p>
              <p className="text-sm leading-6 whitespace-pre-wrap">{o.originalText ?? o.finalText}</p>
              <Sources sources={[(o.originalText ? before : after).source].filter((s) => s != null)} />
            </div>
          )}
        </section>
      ) : null}

      {o.recipients.length || supporters.length || o.opponents.length ? (
        <section className="max-w-3xl space-y-2">
          {o.recipients.length ? <p className="text-sm text-muted-foreground">Addressed to {o.recipients.join(", ")}</p> : null}
          {supporters.length ? (
            <p className="text-sm text-muted-foreground">
              Also supported by {supporters.map((s, i) => (
                <span key={s}>
                  {i ? ", " : ""}
                  <OrgLink slug={s} />
                </span>
              ))}
            </p>
          ) : null}
          {o.opponents.length ? (
            <p className="text-sm text-muted-foreground">
              Opposed by {o.opponents.map((s, i) => (
                <span key={s}>
                  {i ? ", " : ""}
                  <OrgLink slug={s} />
                </span>
              ))}
            </p>
          ) : null}
        </section>
      ) : null}

      {o.amendments.length ? (
        <section className="max-w-3xl space-y-2">
          <h2 className="font-heading text-xl font-extrabold">Amendments</h2>
          <ul className="space-y-1 text-sm">
            {o.amendments.map((a, i) => (
              <li key={i}>
                <span className="text-muted-foreground">{formatDateShort(a.date)}</span> {a.text}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="max-w-3xl space-y-2">
        <h2 className="font-heading text-xl font-semibold">Sources</h2>
        <Sources sources={o.sources} />
      </section>
    </main>
  );
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return researchMetadata("objectives", (await params).id);
}

export default function Page(props: Props) {
  return (
    <Suspense fallback={<LoadingState label="Loading…" />}>
      <ObjectivePage {...props} />
    </Suspense>
  );
}

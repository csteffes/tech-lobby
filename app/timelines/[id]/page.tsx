import { researchMetadata } from "@/lib/research-card";
import { formatDateShort } from "@/lib/format";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Quote, Sources } from "@/components/sources";
import { PageHeading, Pill } from "@/components/ui-bits";
import { evidence, issueName, orgHref, orgName } from "@/lib/evidence";
import { LoadingState } from "@/components/loading-state";

export function generateStaticParams() {
  return evidence.timelines.map((t) => ({ id: t.id }));
}

async function TimelinePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = evidence.timelines.find((item) => item.id === id);
  if (!t) notFound();
  const events = [...t.events].sort((a, b) => a.date.localeCompare(b.date));
  const href = orgHref(t.subject);

  return (
    <main className="page-shell gap-6">
      <Link href="/timelines" className="text-sm text-muted-foreground hover:text-foreground">
        ← All histories
      </Link>
      <PageHeading eyebrow={`${issueName(t.issue)} · ${orgName(t.subject)}`} title={t.title}>
        {t.shift ?? "A history of statements. No change of position is asserted."}
      </PageHeading>
      {href ? (
        <Link href={href} className="text-sm underline-offset-2 hover:underline">
          Open profile
        </Link>
      ) : null}
      <ol className="space-y-4 border-l pl-5">
        {events.map((e, i) => (
          <li key={i} className="relative space-y-1.5">
            <span className="absolute -left-[25px] mt-1.5 size-2.5 rounded-full bg-foreground" aria-hidden />
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">{formatDateShort(e.date)}</span>
              <Pill>{e.kind}</Pill>
            </div>
            <p className="text-sm leading-6">{e.text}</p>
            <Quote text={e.quote} />
            <Sources sources={e.sources} />
          </li>
        ))}
      </ol>
      <p className="max-w-3xl text-xs leading-5 text-muted-foreground">
        Events are listed because each is documented. The order does not establish that an earlier event caused a later one.
      </p>
    </main>
  );
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return researchMetadata("timelines", (await params).id);
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<LoadingState label="Loading…" />}>
      <TimelinePage params={params} />
    </Suspense>
  );
}

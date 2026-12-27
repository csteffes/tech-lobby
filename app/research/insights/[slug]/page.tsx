import Link from "next/link";
import { Suspense } from "react";
import { LoadingState } from "@/components/loading-state";
import { notFound } from "next/navigation";
import { Connections, StorySources } from "@/components/network-highlights";
import { insightArchive, insightBySlug } from "@/lib/insight-archive";
import { researchMetadata } from "@/lib/research-card";
import { StoryActions } from "./story-actions";
import { StoryRoster } from "./story-roster";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return insightArchive().map(({ story }) => ({ slug: story.slug }));
}

export async function generateMetadata({ params }: Props) {
  return researchMetadata("insights", (await params).slug);
}

export default function InsightPage({ params }: Props) {
  return (
    <Suspense fallback={<LoadingState label="Loading insight…" />}>
      <InsightContent params={params} />
    </Suspense>
  );
}

async function InsightContent({ params }: Props) {
  const { slug } = await params;
  const entry = insightBySlug(slug);
  if (!entry) notFound();

  const { story, periods, summary } = entry;
  const related = insightArchive().filter(({ story: other }) =>
    other.slug !== slug && other.category === story.category).slice(0, 2);

  return (
    <main className="page-shell gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/research/insights" className="text-sm font-medium text-primary hover:underline">← All insights</Link>
        <StoryActions slug={slug} title={story.headline} />
      </div>
      <article>
        <div className="grid items-center gap-x-12 gap-y-6 border-b pb-7 md:grid-cols-[1.14fr_1fr] md:pt-4 md:pb-10">
          <div>
            <p className="mb-3 flex flex-wrap gap-x-4 text-sm text-muted-foreground">
              <span className="font-bold text-primary">{story.category}</span>{summary.windowLabel}
            </p>
            <h1 className="font-heading text-[clamp(2rem,3.5vw,3.125rem)] leading-[1.04] font-extrabold tracking-[-.045em] text-balance">
              {story.headline}
            </h1>
            <p className="mt-4 text-base leading-relaxed text-pretty text-muted-foreground">{story.copy}</p>
          </div>
          <Connections diagram={story.diagram} periods={periods} />
        </div>
        <div className="grid items-start gap-x-12 gap-y-5 py-7 md:grid-cols-[2fr_1fr]">
          <div className="max-w-[70ch] space-y-3 text-[15px] leading-6.5 text-pretty">
            {story.detail.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            <Link href={story.action.href} prefetch={false} className="inline-block py-1 text-sm font-semibold text-primary hover:underline">
              {story.action.label} →
            </Link>
          </div>
          <aside className="space-y-2 border-l-2 border-blue-200 pl-5 text-[13px] leading-relaxed text-muted-foreground">
            <h2 className="font-semibold text-foreground">Reading the records</h2>
            <p>These AI-related reports list the House, Senate or both. {story.category === "Bills"
              ? "A bill mention alone doesn’t tell us whether a client supported it."
              : "Shared representation alone doesn’t establish coordination."}</p>
            <Link href="/research/lobbying-map#method" className="font-medium text-primary hover:underline">How we count →</Link>
          </aside>
        </div>
        <StoryRoster story={story} periods={periods} />
        <details className="border-y">
          <summary className="cursor-pointer py-4 text-sm font-semibold text-primary hover:underline">
            Original filings ({summary.count})
          </summary>
          <StorySources story={story} periods={periods} />
        </details>
      </article>
      {related.length > 0 && (
        <section>
          <h2 className="home-heading mb-3">More in {story.category}</h2>
          <div className="grid gap-4 sm:grid-cols-2 sm:gap-10">
            {related.map(({ story: item }) => (
              <Link key={item.slug} href={"/research/insights/" + item.slug}
                className="font-heading text-xl leading-snug font-bold text-pretty hover:text-primary">
                {item.headline} <span className="text-primary">→</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

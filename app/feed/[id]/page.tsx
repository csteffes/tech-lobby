import { researchMetadata } from "@/lib/research-card";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { FeedArticle } from "@/components/feed-list";
import { LoadingState } from "@/components/loading-state";
import { feedItemById, publicRow } from "@/lib/feed";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return researchMetadata("feed", (await params).id);
}

export default function FeedItemPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<LoadingState label="Loading…" />}>
      <ItemContent params={params} />
    </Suspense>
  );
}

async function ItemContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = feedItemById(id);
  if (!item) notFound();

  return (
    <main className="mx-auto w-full max-w-[850px] px-4 py-6 sm:px-6 sm:py-9">
      <Link href="/feed" className="text-sm font-medium text-primary hover:underline">← AI policy feed</Link>
      <FeedArticle row={publicRow(item)} detail />
    </main>
  );
}

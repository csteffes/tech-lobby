import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PageHeading, SourceLink } from "@/components/ui-bits";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDay } from "@/lib/congress";
import { feedItems, kindLabel } from "@/lib/feed";
import { specificWhy } from "@/lib/feed-why";
import { formatMoney } from "@/lib/format";
import { LoadingState } from "@/components/loading-state";

export default function FeedItemPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<LoadingState label="Loading…" />}>
      <ItemContent params={params} />
    </Suspense>
  );
}

async function ItemContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = feedItems().find((entry) => entry.id === decodeURIComponent(id));
  if (!item) notFound();

  return (
    <main className="page-shell max-w-3xl gap-5">
      <Link href="/feed" className="text-sm text-muted-foreground hover:text-foreground">
        ← Feed
      </Link>
      <PageHeading eyebrow={`${kindLabel(item.kind)} · ${formatDay(item.date)}`} title={item.title} />
      <Card>
        <CardHeader>
          <CardTitle>What happened</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-6">
          <p>{item.summary}</p>
          {specificWhy(item.why) ? (
            <p>
              <span className="font-semibold">Why it matters:</span> {specificWhy(item.why)}
            </p>
          ) : null}
          {item.amount != null ? (
            <p>
              <span className="font-semibold">Amount:</span> {formatMoney(item.amount)}
            </p>
          ) : null}
          {item.legislation ? (
            <p>
              <span className="font-semibold">Legislation:</span>{" "}
              <Link href={`/bills/${item.legislation.slug}`} className="underline underline-offset-2">
                {item.legislation.label}
              </Link>
            </p>
          ) : null}
          <p className="flex flex-wrap gap-3">
            <SourceLink href={item.source.url}>{item.source.label}</SourceLink>
            {item.href ? (
              <Link href={item.href} className="underline underline-offset-2">
                Open the full record
              </Link>
            ) : null}
          </p>
        </CardContent>
      </Card>
    </main>
  );
}

"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import { ScrollRow } from "@/components/scroll-row";
import type { FeedItem } from "@/lib/feed";
import { specificWhy } from "@/lib/feed-why";

const KINDS = [
  { id: "all", label: "Everything" },
  { id: "lobbying", label: "Lobbying" },
  { id: "campaign", label: "Campaign money" },
  { id: "legislation", label: "Legislation" },
  { id: "regulation", label: "Federal Register" },
  { id: "policy", label: "Policy" },
] as const;

function day(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export function FeedList({ items }: { items: FeedItem[] }) {
  const [kind, setKind] = useState<(typeof KINDS)[number]["id"]>("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(30);
  const [copied, setCopied] = useState<string | null>(null);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return items.filter((item) => {
      if (kind !== "all" && item.kind !== kind) return false;
      if (!needle) return true;
      return `${item.title} ${item.summary} ${item.entities.map((e) => e.name).join(" ")} ${item.legislation?.label ?? ""}`
        .toLowerCase()
        .includes(needle);
    });
  }, [items, kind, query]);

  async function share(item: FeedItem) {
    const url = `${window.location.origin}/feed/${encodeURIComponent(item.id)}`;
    if (navigator.share) {
      await navigator.share({ title: item.title, url }).catch(() => undefined);
      return;
    }
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    setCopied(item.id);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 border-y border-border py-3 sm:flex-row sm:items-center sm:justify-between">
        <ScrollRow wrap>
          {KINDS.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => {
                setKind(option.id);
                setLimit(30);
              }}
              className={
                kind === option.id
                  ? "border-b-2 border-foreground py-2 text-sm font-semibold whitespace-nowrap text-foreground"
                  : "border-b-2 border-transparent py-2 text-sm font-semibold whitespace-nowrap text-muted-foreground hover:text-foreground"
              }
            >
              {option.label}
            </button>
          ))}
        </ScrollRow>
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search the feed" aria-label="Search the feed" className="h-10 sm:max-w-xs" />
      </div>

      {visible.length === 0 ? (
        <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">Nothing matches.</p>
      ) : (
        <ol className="space-y-3">
          {visible.slice(0, limit).map((item) => (
            <li key={item.id} id={item.id} className="rounded-xl border border-border bg-card p-3 sm:p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <time dateTime={item.date}>{day(item.date)}</time>
                <span className="rounded-md border border-border px-1.5 py-0.5 font-medium">{item.kind === "vote" ? "Vote" : KINDS.find((k) => k.id === item.kind)?.label}</span>
                {item.legislation ? (
                  <Link href={`/bills/${item.legislation.slug}`} className="underline underline-offset-2">
                    {item.legislation.label}
                  </Link>
                ) : null}
              </div>
              <h2 className="mt-1.5 text-[15px] leading-6 font-semibold">
                <Link href={`/feed/${encodeURIComponent(item.id)}`} className="underline-offset-2 hover:underline">
                  {item.title}
                </Link>
              </h2>
              <p className="mt-1 line-clamp-3 text-sm leading-6 text-muted-foreground">{item.summary}</p>
              {specificWhy(item.why) ? (
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  <span className="font-medium text-foreground">Why it matters:</span> {specificWhy(item.why)}
                </p>
              ) : null}
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                {item.href ? (
                  <Link href={item.href} className="text-primary underline-offset-2 hover:underline">
                    Open record
                  </Link>
                ) : null}
                <a href={item.source.url} target="_blank" rel="noreferrer" className="text-primary underline-offset-2 hover:underline">
                  {item.source.label}
                </a>
                <button type="button" onClick={() => share(item)} className="text-muted-foreground underline-offset-2 hover:underline">
                  {copied === item.id ? "Link copied" : "Share"}
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}
      {visible.length > limit ? (
        <button type="button" onClick={() => setLimit((v) => v + 40)} className="w-full rounded-lg bg-muted px-4 py-2 text-xs font-medium hover:bg-muted/80">
          Show more ({visible.length - limit} remaining)
        </button>
      ) : null}
    </div>
  );
}

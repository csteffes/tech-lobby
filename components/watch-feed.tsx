"use client";

import Link from "next/link";
import { FollowButton, useFollows } from "@/components/follow-button";

export type WatchItem = {
  id: string;
  date: string;
  title: string;
  summary: string;
  href: string;
  keys: string[];
};

export function WatchFeed({ items, suggestions }: { items: WatchItem[]; suggestions: { kind: string; slug: string; name: string }[] }) {
  const follows = useFollows();
  const keys = new Set(follows.map((f) => `${f.kind}:${f.slug}`));
  const matched = items.filter((item) => item.keys.some((k) => keys.has(k)));

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h2 className="font-heading text-xl font-extrabold">Following</h2>
        {follows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing followed yet. Follow an organization, bill, issue or provision and its developments appear here.</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {follows.map((f) => (
              <li key={`${f.kind}:${f.slug}`} className="flex items-center gap-2 rounded-md border px-2 py-1 text-sm">
                <span>{f.name}</span>
                <FollowButton {...f} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="font-heading text-xl font-extrabold">Add</h2>
        <ul className="flex flex-wrap gap-2">
          {suggestions
            .filter((s) => !keys.has(`${s.kind}:${s.slug}`))
            .map((s) => (
              <li key={`${s.kind}:${s.slug}`} className="flex items-center gap-2 rounded-md border px-2 py-1 text-sm">
                <span>{s.name}</span>
                <FollowButton {...s} />
              </li>
            ))}
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-heading text-xl font-extrabold">Developments</h2>
        {follows.length > 0 && matched.length === 0 ? (
          <p className="text-sm text-muted-foreground">No recorded developments match what you follow.</p>
        ) : null}
        <ul className="divide-y rounded-xl border">
          {matched.slice(0, 100).map((item) => (
            <li key={item.id} className="px-4 py-3">
              <p className="text-xs text-muted-foreground">{item.date}</p>
              <Link href={item.href} className="text-sm font-semibold underline-offset-2 hover:underline">
                {item.title}
              </Link>
              <p className="text-sm text-muted-foreground">{item.summary}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

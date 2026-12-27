"use client";

import Link from "next/link";
import displayNames from "@/data/company-display-names.json";
import { FeedList } from "@/components/feed-list";
import { FollowButton, useFollows } from "@/components/follow-button";
import { followKey, savedHref, type Follow } from "@/lib/watchlist";

export function WatchFeed({ suggestions, overrides }: { suggestions: Follow[]; overrides: Record<string, string> }) {
  // Older saves include the name as it appeared when the reader followed it.
  const follows = useFollows().map((entry) =>
    entry.kind === "org" && Object.hasOwn(displayNames, entry.slug)
      ? { ...entry, name: displayNames[entry.slug as keyof typeof displayNames] }
      : entry,
  );
  const saved = follows.filter((entry) => entry.kind === "insight");
  const subscriptions = follows.filter((entry) => entry.kind !== "insight");
  const keys = new Set(subscriptions.map(followKey));
  const available = suggestions.filter((s) => !keys.has(followKey(s)));
  const profiles = (entries: Follow[]) => (
    <ul className="mt-3 flex flex-wrap gap-2">
      {entries.map((entry) => (
        <li key={followKey(entry)} className="flex max-w-full items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm">
          <Link href={savedHref(entry, overrides)} className="min-w-0 font-medium text-primary hover:underline wrap-anywhere">
            {entry.name}
          </Link>
          <FollowButton {...entry} />
        </li>
      ))}
    </ul>
  );

  return (
    <div className="mt-5 space-y-6">
      {saved.length > 0 && (
        <section aria-labelledby="saved-insights">
          <h2 id="saved-insights" className="font-heading text-xl font-extrabold">Saved insights</h2>
          {profiles(saved)}
        </section>
      )}
      {subscriptions.length ? (
        <>
          <details open={subscriptions.length <= 5}>
            <summary className="w-fit cursor-pointer font-semibold">Following ({subscriptions.length})</summary>
            {profiles(subscriptions)}
          </details>
          <section aria-labelledby="watch-updates">
            <h2 id="watch-updates" className="font-heading text-xl font-extrabold">Latest updates</h2>
            <p className="mt-1 text-[13px] text-muted-foreground">Member updates include sponsorships, cosponsorships, selected votes and tracked independent spending.</p>
            <FeedList watch />
          </section>
        </>
      ) : saved.length ? null : (
        <p className="border-y py-4 text-sm">Follow a company, member of Congress, bill, issue or provision to see its updates here.</p>
      )}
      {available.length > 0 && (
        <details open={!follows.length} className="border-t pt-4">
          <summary className="w-fit cursor-pointer font-semibold">Suggested follows</summary>
          {profiles(available)}
        </details>
      )}
      <nav className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium text-primary" aria-label="Find more to follow">
        <Link className="hover:underline" href="/companies">Browse companies</Link>
        <Link className="hover:underline" href="/people">Browse Congress</Link>
        <Link className="hover:underline" href="/bills">Browse bills</Link>
        <Link className="hover:underline" href="/research/insights">Browse insights</Link>
      </nav>
    </div>
  );
}

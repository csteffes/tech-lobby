import Link from "next/link";
import { WatchFeed } from "@/components/watch-feed";
import { bills, legislatorById } from "@/lib/congress";
import { evidence, issues, orgHref, positionedOrgs } from "@/lib/evidence";
import { fec } from "@/lib/fec";
import { feedItems } from "@/lib/feed";
import { MAJOR_AI_COMPANIES, type Follow } from "@/lib/watchlist";

export const metadata = {
  title: "Your watchlist · Lobbied",
  description: "Follow companies, members of Congress, bills, issues and provisions. See the latest matching records.",
};

export default function WatchPage() {
  const organizations = positionedOrgs();
  const overrides = Object.fromEntries([
    ...organizations.map((org) => ["org:" + org.slug, orgHref(org.slug) ?? "/compare?orgs=" + org.slug]),
    ...fec.superPacs.map((pac) => ["org:" + pac.slug, "/money/" + pac.slug]),
  ]);
  const featured = [...bills].sort((a, b) => (b.introduced ?? "").localeCompare(a.introduced ?? ""));
  const people = new Set(featured.map((b) => legislatorById(b.sponsor)));
  const available = new Set(feedItems().flatMap((item) => item.keys));
  for (const p of evidence.provisions) available.add("issue:" + p.issue);
  const suggestions: Follow[] = [
    ...MAJOR_AI_COMPANIES.slice(0, 4).map(({ slug, name }) => ({ kind: "org", slug, name })),
    ...[...people].flatMap((p) => p ? [{ kind: "person", slug: p.slug, name: p.name }] : []).slice(0, 3),
    ...bills.filter((b) => b.stage !== "introduced").slice(0, 4).map((b) => ({ kind: "bill", slug: b.slug, name: b.label })),
    ...issues.filter((issue) => available.has("issue:" + issue.slug)).map((i) => ({ kind: "issue", slug: i.slug, name: i.name })),
    ...evidence.provisions.map((p) => ({ kind: "provision", slug: p.id, name: p.name })),
  ];

  return (
    <main className="mx-auto w-full max-w-[850px] px-4 py-6 sm:px-6 sm:py-9">
      <h1 className="font-heading text-[28px] font-extrabold tracking-tight">Your watchlist</h1>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">
        Saved in this browser. Lobbied checks your selections for matching updates.{" "}
        <Link href="/feed" className="text-primary hover:underline">All updates →</Link>
      </p>
      <WatchFeed overrides={overrides} suggestions={suggestions} />
    </main>
  );
}

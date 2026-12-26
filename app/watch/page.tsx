import { WatchFeed, type WatchItem } from "@/components/watch-feed";
import { PageHeading } from "@/components/ui-bits";
import { bills } from "@/lib/congress";
import { evidence, issues, orgName, positionedOrgs } from "@/lib/evidence";
import { feedItems } from "@/lib/feed";

export const metadata = {
  title: "Your watchlist · Congress Tracker",
  description: "Follow companies, bills, issues and provisions, and see the developments that match.",
};

export default function WatchPage() {
  const items: WatchItem[] = [];
  for (const item of feedItems()) {
    const keys = item.entities.map((e) => `org:${e.slug}`);
    if (item.legislation) keys.push(`bill:${item.legislation.slug}`);
    items.push({ id: item.id, date: item.date, title: item.title, summary: item.summary, href: item.href ?? `/feed/${item.id}`, keys });
  }
  for (const e of evidence.events) {
    if (e.issue) {
      const existing = items.find((item) => item.id === `ev-${e.id}`);
      if (existing) existing.keys.push(`issue:${e.issue}`);
    }
  }
  for (const p of evidence.provisions) {
    for (const step of p.steps) {
      items.push({ id: `pv-${p.id}-${step.date}-${step.vehicle}`, date: step.date, title: `${p.name}: ${step.vehicle}`, summary: step.text, href: `/provisions/${p.id}`, keys: [`provision:${p.id}`, `issue:${p.issue}`] });
    }
  }
  items.sort((a, b) => b.date.localeCompare(a.date));

  const suggestions = [
    ...positionedOrgs().slice(0, 12).map((o) => ({ kind: "org", slug: o.slug, name: o.name })),
    ...issues.map((i) => ({ kind: "issue", slug: i.slug, name: i.name })),
    ...evidence.provisions.map((p) => ({ kind: "provision", slug: p.id, name: p.name })),
    ...bills.filter((b) => b.stage !== "introduced").slice(0, 8).map((b) => ({ kind: "bill", slug: b.slug, name: `${b.label} ${b.title}` })),
  ];
  void orgName;

  return (
    <main className="page-shell gap-6">
      <PageHeading eyebrow="Personalized tracking" title="Your watchlist">
        Follows are saved in this browser only. Email alerts and scheduled digests need a mail service and an account
        system, which this site does not have yet. Until then, this page and the{" "}
        <a href="/feed.xml" className="underline-offset-2 hover:underline">
          RSS feed
        </a>{" "}
        are the ways to keep up.
      </PageHeading>
      <WatchFeed items={items} suggestions={suggestions} />
    </main>
  );
}

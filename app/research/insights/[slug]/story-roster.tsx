import Link from "next/link";
import { getLobbyingMap } from "@/lib/lobbying-map";
import type { MapPeriod } from "@/lib/lobbying-map-types";
import { congressActivities, type NetworkStory } from "@/lib/network-stories";
import { withQuery } from "@/lib/query";

const toggle = "cursor-pointer py-4 text-sm font-semibold text-primary hover:underline";

export function StoryRoster({ story, periods }: { story: NetworkStory; periods: MapPeriod[] }) {
  const { diagram } = story;
  if (diagram.layout === "roster") {
    // The story guard verifies that the qualifying IDs agree across all five clients.
    const people = new Map<number, { name: string; first: string }>();
    story.sources[0].urls.forEach((urls, q) => {
      for (const url of urls) {
        for (const row of congressActivities(url)) {
          for (const { id, name } of row.lobbyists) {
            if (id !== null && !people.has(id)) people.set(id, { name, first: periods[q].label });
          }
        }
      }
    });
    return (
      <details className="border-t">
        <summary className={toggle}>See all {people.size} lobbyists</summary>
        <ul className="grid gap-x-5 gap-y-2 pb-6 text-sm sm:grid-cols-2 lg:grid-cols-4">
          {[...people].sort(([, a], [, b]) => a.name.localeCompare(b.name)).map(([id, { name, first }]) => (
            <li key={id}>{name}{first !== periods[0].label &&
              <span className="ml-2 text-xs font-medium text-primary">Added {first}</span>}</li>
          ))}
        </ul>
      </details>
    );
  }

  if (diagram.layout !== "cloud" && diagram.layout !== "pairs") return null;
  const period = periods[3].id;
  const map = getLobbyingMap(period)!;
  const companies = diagram.layout === "cloud" ? diagram.companies.map((c) => c.slug)
    : ["openai", "anthropic", "google", "meta-platforms"];
  const firms = new Map(map.firms.map((firm) => [firm.slug, firm]));
  return (
    <details className="border-t">
      <summary className={toggle}>Compare outside firms by company</summary>
      <div className="flex flex-wrap justify-between gap-4 pb-6">
        {companies.map((company) => {
          const links = map.links.filter((l) => l.company === company).map((l) => firms.get(l.firm)!)
            .sort((a, b) => a.shortName.localeCompare(b.shortName));
          return (
            <section key={company} className="min-w-44 flex-1 text-sm">
              <h2 className="mb-1 font-bold">{map.companies.find((c) => c.slug === company)?.shortName} · {links.length}</h2>
              <ul>
                {links.map(({ slug, shortName }) => (
                  <li key={slug}>
                    <Link className="inline-block py-1 text-primary hover:underline pointer-coarse:py-3" prefetch={false}
                      href={withQuery("/research/lobbying-map", { period, quarter: "all", company, all: 1, detail: "firm:" + slug })}>
                      {shortName}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </details>
  );
}

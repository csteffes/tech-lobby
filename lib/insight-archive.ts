import { getLobbyingMap } from "@/lib/lobbying-map";
import { networkStories } from "@/lib/network-stories";

// An edition keeps its reviewed window even after the homepage advances to a
// new quarter. Never publish the scanner's unreviewed leads here.
const editions = ["2026-q3"];

function buildArchive() {
  return editions.flatMap((end) => {
    const map = getLobbyingMap(end);
    if (!map) return [];
    const { periods } = map;
    const windowLabel = periods[0].label + " – " + periods[3].label;
    return networkStories(map).map((story) => {
      const { category, slug, headline, copy, diagram, sources } = story;
      const companies = diagram.companies.map(({ slug, label }) => ({ slug, label }));
      const terms = [
        ...story.detail, ...companies.map((c) => c.label),
        ...diagram.labels.flatMap(({ label, href }) => [label, href.startsWith("/bills/") ? href.slice(7) : ""]),
        ...new Set(sources.flatMap(({ client, firm }) => [client, firm])),
      ].join(" ");
      const count = new Set(sources.flatMap(({ urls }) => urls.flat())).size;
      const summary = { category, slug, headline, copy, companies, windowLabel, count, terms };
      return { story, periods, summary };
    });
  });
}

let archive: ReturnType<typeof buildArchive> | undefined;

export function insightArchive() {
  return archive ??= buildArchive();
}

export type InsightSummary = ReturnType<typeof insightArchive>[number]["summary"];

export function insightBySlug(slug: string) {
  return insightArchive().find((entry) => entry.story.slug === slug);
}

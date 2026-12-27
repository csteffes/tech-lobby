import lobbying from "@/data/nonprofit-lobbying.json";
import { withQuery } from "@/lib/query";

// These are legal entities, not keyword matches. In particular, "public-first-pac"
// identifies a different organization in the campaign finance data.
export const nonprofits = [
  { slug: "americans-for-responsible-innovation", name: "Americans for Responsible Innovation", alias: "ari" },
  { slug: "code-org", name: "Code.org", alias: "codeai" },
  { slug: "future-of-life-institute", name: "Future of Life Institute", alias: "fli" },
  { slug: "public-first-action", name: "Public First Action", alias: "public-first-action-inc" },
  { slug: "public-knowledge", name: "Public Knowledge", alias: "public-knowledge" },
];

export function nonprofitBySlug(slug: string) {
  return nonprofits.find((org) => org.slug === slug);
}

export function nonprofitForEntity(slug: string) {
  return nonprofits.find((org) => org.slug === slug || org.alias === slug);
}

export const reportingYears = [...new Set(Object.values(lobbying.coverage).flatMap(c => c.searchedYears.map(String)))].sort();
export type ReportYear = (typeof reportingYears)[number] | undefined;
export type NonprofitQuery = Promise<{ year?: string | string[] }>;

export function reportYear(value: unknown): ReportYear {
  return reportingYears.find((year) => year === value);
}

export function nonprofitHref(slug?: string, year?: ReportYear) {
  return withQuery(slug ? "/nonprofits/" + slug : "/nonprofits", { year });
}

export function correctionHref(name: string) {
  return withQuery("https://github.com/csteffes/tech-lobby/issues/new", {
    title: "Correction request for " + name,
    body: "Record and reporting period\n\nProposed correction\n\nPublic source URL\n\nPlease leave out private contact details and employee names.",
  });
}

import type { InsightSummary } from "@/lib/insight-archive";

// Match spelling variations such as S. 2750, S 2750 and s2750.
function normalize(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function insightMatches(item: InsightSummary, query: string) {
  const needle = normalize(query);
  if (!needle) return !query.trim();
  if (needle.length === 1) return item.companies.some(({ label }) => normalize(label) === needle);
  return [item.headline, item.copy, item.terms].some((value) => normalize(value).includes(needle));
}

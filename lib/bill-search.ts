import type { Bill } from "@/lib/congress";

/** Convert a congressional citation to its URL slug without removing punctuation from bill titles. */
export function billSearchKey(query: string): string {
  const text = query.trim().toLowerCase();
  const compact = text.replace(/[.\s-]+/g, "");
  return /^(?:hr|s|[hs](?:j|con)?res)\d+$/.test(compact) ? compact : text;
}

export function billSearchText(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function billMatchesQuery(
  bill: Pick<Bill, "slug" | "label" | "title" | "officialTitle" | "aliases">,
  query: string,
): boolean {
  const key = billSearchText(query);
  if (!key) return !query.trim();
  return [bill.slug, bill.label, bill.title, bill.officialTitle, ...bill.aliases ?? []]
    .some((text) => billSearchText(text).includes(key));
}

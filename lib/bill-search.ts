/** Convert a congressional citation to its URL slug without removing punctuation from bill titles. */
export function billSearchKey(query: string): string {
  const text = query.trim().toLowerCase();
  const compact = text.replace(/[.\s-]+/g, "");
  return /^(?:hr|s|[hs](?:j|con)?res)\d+$/.test(compact) ? compact : text;
}

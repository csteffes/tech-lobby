import reviewedClients from "./reviewed-clients.json";

// Previously saved company selections can outlive the profile that created them.
export const mergedCompanies = new Map<string, { slug: string; name: string }>([
  ["duck-duck-go", { slug: "duckduckgo", name: "DuckDuckGo" }],
  ["x-inc-f-k-a-twitter", { slug: "x-corp", name: "X Corp." }],
  ...reviewedClients.map(({ old, slug, name }) => [old, { slug, name }] as const),
]);

export function currentCompanySlug(slug: string) {
  return mergedCompanies.get(slug)?.slug ?? slug;
}

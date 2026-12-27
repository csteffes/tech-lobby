// Previously saved company selections can outlive the profile that created them.
export const mergedCompanies = new Map([
  ["duck-duck-go", { slug: "duckduckgo", name: "DuckDuckGo" }],
  ["x-inc-f-k-a-twitter", { slug: "x-corp", name: "X Corp." }],
]);

export function currentCompanySlug(slug: string) {
  return mergedCompanies.get(slug)?.slug ?? slug;
}

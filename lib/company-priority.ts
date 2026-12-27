// Editorial display order only. Apply after matching records and assigning ranks.
export const priorityCompanies = [
  { slug: "nvidia", name: "NVIDIA" },
  { slug: "openai", name: "OpenAI" },
  { slug: "anthropic", name: "Anthropic" },
] as const;
export const priorityCompanySlugs: readonly string[] = priorityCompanies.map(company => company.slug);
const priority = new Map(priorityCompanySlugs.map((slug, index) => [slug, index]));

export function compareCompanyPriority(a: string, b: string) {
  return (priority.get(a) ?? priority.size) - (priority.get(b) ?? priority.size);
}

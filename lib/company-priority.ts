// Editorial display order only. Apply after matching records and assigning ranks.
export const priorityCompanySlugs: readonly string[] = ["nvidia", "openai", "anthropic"];
const priority = new Map(priorityCompanySlugs.map((slug, index) => [slug, index]));

export function compareCompanyPriority(a: string, b: string) {
  return (priority.get(a) ?? priority.size) - (priority.get(b) ?? priority.size);
}

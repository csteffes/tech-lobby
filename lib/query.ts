import type { ScopeId } from "@/lib/format";

export function withQuery(
  basePath: string,
  params: Record<string, string | number | null | undefined>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value == null || value === "") continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

/** Keep Overview scope off the URL when it is the site default, matching existing links. */
export function scopeParam(scope: ScopeId | undefined): string | undefined {
  if (!scope || scope === "tech-company") return undefined;
  return scope;
}

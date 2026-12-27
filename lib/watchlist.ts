import { priorityCompanies } from "@/lib/company-priority";
import { mergedCompanies } from "@/lib/company-aliases";

const colors = { nvidia: "#76B900", openai: "#10A37F", anthropic: "#D97757" };
export const MAJOR_AI_COMPANIES = [
  ...priorityCompanies.map(company => ({ ...company, color: colors[company.slug] })),
  { slug: "google", name: "Google", color: "#EA4335" },
  { slug: "spacex", name: "SpaceX", color: "#111827" },
  { slug: "meta-platforms", name: "Meta", color: "#0668E1" },
  { slug: "amazon", name: "Amazon", color: "#FF9900" },
  { slug: "microsoft", name: "Microsoft", color: "#00A4EF" },
] as const;

export type MajorAiCompanySlug = (typeof MAJOR_AI_COMPANIES)[number]["slug"];

export type Follow = { kind: string; slug: string; name: string; href?: string };

export function followKey(entry: Pick<Follow, "kind" | "slug">) {
  return entry.kind + ":" + entry.slug;
}

export function parseFollows(raw: string): Follow[] {
  try {
    const rows: unknown = JSON.parse(raw);
    if (!Array.isArray(rows)) return [];
    const unique = new Map<string, Follow>();
    for (const entry of rows) {
      if (!entry || typeof entry.kind !== "string" || typeof entry.slug !== "string" || typeof entry.name !== "string") continue;
      if (!["org", "person", "bill", "issue", "provision", "insight"].includes(entry.kind) || !entry.slug) continue;
      const merged = entry.kind === "org" && mergedCompanies.get(entry.slug);
      const saved = merged ? { kind: "org", ...merged, href: "/companies/" + merged.slug } : entry;
      unique.set(followKey(saved), saved);
    }
    return [...unique.values()];
  } catch {
    return [];
  }
}

/** Accept only our own profile paths, including legacy follows without an href. */
export function savedHref(entry: Follow, overrides: Record<string, string>) {
  if (entry.kind === "insight") return "/research/insights/" + encodeURIComponent(entry.slug);
  const path = overrides[followKey(entry)] ?? entry.href;
  if (typeof path === "string" && /^\/(companies|people|bills|provisions|money|nonprofits|compare)[/?]/.test(path)) return path;
  const id = encodeURIComponent(entry.slug);
  switch (entry.kind) {
    case "person": return "/people/" + id;
    case "bill": return "/bills/" + id;
    case "provision": return "/provisions/" + id;
    case "issue": return "/compare?issue=" + id;
    default: return "/companies/" + id;
  }
}

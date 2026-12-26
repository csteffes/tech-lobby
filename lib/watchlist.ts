export const MAJOR_AI_COMPANIES = [
  { slug: "openai", name: "OpenAI", color: "#10A37F" },
  { slug: "google", name: "Google", color: "#EA4335" },
  { slug: "anthropic", name: "Anthropic", color: "#D97757" },
  { slug: "spacex", name: "SpaceX", color: "#111827" },
  { slug: "meta-platforms", name: "Meta", color: "#0668E1" },
  { slug: "amazon", name: "Amazon", color: "#FF9900" },
  { slug: "nvidia", name: "Nvidia", color: "#76B900" },
  { slug: "microsoft", name: "Microsoft", color: "#00A4EF" },
] as const;

export type MajorAiCompanySlug = (typeof MAJOR_AI_COMPANIES)[number]["slug"];

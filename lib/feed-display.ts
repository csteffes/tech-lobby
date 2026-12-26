// Browser-safe feed types. Raw disclosures, matching keys and indexes stay on the server.
export const feedKinds = {
  policy: "Policy",
  legislation: "Legislation",
  lobbying: "Lobbying",
  campaign: "Campaign money",
  regulation: "Federal Register",
} as const;
export type FeedKind = keyof typeof feedKinds;
export const kindLabel = (kind: FeedKind) => feedKinds[kind];
export type FeedSource = { label: string; url: string };
export type FeedTarget = { kind: string; slug: string; name: string; href: string };

export type FeedRow = {
  id: string;
  date: string;
  kind: FeedKind;
  status: string;
  title: string;
  summary: string;
  legislation: { slug: string; label: string } | null;
  reference?: string;
  sources: FeedSource[];
  targets: FeedTarget[];
  details: string[];
  detailLabel?: string;
  links: FeedSource[];
  matched?: string[];
};

export type FeedResults = { rows: FeedRow[]; total: number };
export type FeedCoverage = { kind: FeedKind; latest: string; retrieved?: string | null; scope: string };

export function feedDate(iso: string, short = false): string {
  const [year, month, day] = iso.split("-");
  if (!month) return year;
  return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day || 1))).toLocaleDateString("en-US", {
    month: "short", year: short && day ? undefined : "numeric", day: day ? "numeric" : undefined, timeZone: "UTC",
  });
}

export function feedHref(id: string) {
  return "/feed/" + encodeURIComponent(id);
}

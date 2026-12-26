"use client";

import { useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Sources } from "@/components/sources";
import { Input } from "@/components/ui/input";
import type { Issue, Position } from "@/lib/evidence";

type Org = { slug: string; name: string; count: number };

const DEFAULT = ["openai", "anthropic", "google", "meta-platforms", "microsoft", "nvidia"];

const SHORT: Record<Position["stance"], string> = {
  support: "Supports",
  oppose: "Opposes",
  conditional: "Conditional",
  mixed: "Mixed",
  "no-position": "None stated",
};

function documentedDisagree(stances: Set<Position["stance"]>) {
  return stances.has("support") && stances.has("oppose");
}

export function CompareBoard({
  orgs,
  issues,
  positions,
}: {
  orgs: Org[];
  issues: Issue[];
  positions: Position[];
}) {
  const available = useMemo(() => new Set(orgs.map((o) => o.slug)), [orgs]);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const urlOrgs = searchParams.get("orgs");
  const urlIssue = searchParams.get("issue");
  const urlIssues = searchParams.get("issues");
  const [selected, setSelected] = useState<string[]>(() => {
    const fromUrl = urlOrgs?.split(",").filter((slug) => available.has(slug));
    if (fromUrl?.length) return [...new Set(fromUrl)];
    return DEFAULT.filter((slug) => available.has(slug));
  });
  const [open, setOpen] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [disagreementsOnly, setDisagreementsOnly] = useState(false);

  const nameCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const org of orgs) counts.set(org.name, (counts.get(org.name) ?? 0) + 1);
    return counts;
  }, [orgs]);

  const byKey = useMemo(() => {
    const map = new Map<string, Position>();
    for (const p of positions) map.set(`${p.entity}|${p.issue}`, p);
    return map;
  }, [positions]);

  const persist = (next: string[]) => {
    setSelected(next);
    const params = new URLSearchParams(searchParams.toString());
    if (next.length) params.set("orgs", next.join(","));
    else params.delete("orgs");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const toggle = (slug: string) =>
    persist(selected.includes(slug) ? selected.filter((s) => s !== slug) : [...selected, slug]);

  const nameOf = (slug: string) => {
    const org = orgs.find((o) => o.slug === slug);
    if (!org) return slug;
    return (nameCounts.get(org.name) ?? 0) > 1 ? `${org.name} (${org.slug})` : org.name;
  };

  const visibleIssues = useMemo(() => {
    let list = issues;
    if (urlIssue) list = list.filter((issue) => issue.slug === urlIssue);
    if (urlIssues) {
      const allowed = new Set(urlIssues.split(","));
      list = list.filter((issue) => allowed.has(issue.slug));
    }
    if (!disagreementsOnly) return list;
    return list.filter((issue) => {
      const stances = new Set(
        selected
          .map((slug) => byKey.get(`${slug}|${issue.slug}`)?.stance)
          .filter((stance): stance is Position["stance"] => Boolean(stance)),
      );
      return documentedDisagree(stances);
    });
  }, [issues, urlIssue, urlIssues, disagreementsOnly, selected, byKey]);

  const matches = orgs.filter((org) => {
    const needle = query.trim().toLowerCase();
    if (!needle) return false;
    return `${org.name} ${org.slug}`.toLowerCase().includes(needle);
  }).slice(0, 8);

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <div className="flex flex-wrap gap-3 sm:items-center">
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search organizations"
            aria-label="Search organizations to compare"
            className="h-10 sm:max-w-sm"
          />
          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={disagreementsOnly}
              onChange={(event) => setDisagreementsOnly(event.target.checked)}
            />
            Show disagreements only
          </label>
          {(urlIssue || urlIssues) && (
            <Link href={selected.length ? `/compare?orgs=${selected.join(",")}` : "/compare"}
              onClick={() => setDisagreementsOnly(false)} className="text-sm text-primary hover:underline">
              Show all {issues.length} issues
            </Link>
          )}
        </div>
        {matches.length ? (
          <ul className="divide-y rounded-md border">
            {matches.map((org) => (
              <li key={org.slug}>
                <button
                  type="button"
                  onClick={() => {
                    toggle(org.slug);
                    setQuery("");
                  }}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-muted"
                >
                  <span>{nameOf(org.slug)}</span>
                  <span className="text-xs text-muted-foreground">{selected.includes(org.slug) ? "Selected" : "Add"}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-wrap gap-1.5">
          {selected.map((slug) => (
            <button
              key={slug}
              type="button"
              onClick={() => toggle(slug)}
              aria-label={`Remove ${nameOf(slug)}`}
              className="rounded-md bg-muted px-2.5 py-2 text-xs font-medium hover:text-primary"
            >
              {nameOf(slug)} ×
            </button>
          ))}
        </div>
      </div>

      {selected.length === 0 ? (
        <p className="py-6 text-sm text-muted-foreground">Choose organizations to compare.</p>
      ) : visibleIssues.length === 0 ? (
        <p className="py-6 text-sm text-muted-foreground">
          {disagreementsOnly ? "No documented disagreements in this selection." : "No issues match this filter."}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full table-fixed text-left text-sm max-lg:block">
            <thead className="max-lg:sr-only">
              <tr className="border-b text-muted-foreground">
                <th scope="col" className="w-56 py-3 pr-3 font-medium">Issue</th>
                {selected.map((slug) => (
                  <th key={slug} scope="col" className="w-32 px-2 py-3 font-medium wrap-anywhere">
                    {nameOf(slug)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="max-lg:block">
              {visibleIssues.map((issue) => (
                <tr key={issue.slug} className="border-b align-top max-lg:block max-lg:pb-3">
                  <th scope="row" className="py-4 text-left font-semibold max-lg:block lg:pr-4">
                    {issue.name}
                    <span className="mt-1 block text-xs leading-5 font-normal text-muted-foreground">{issue.proposition}</span>
                  </th>
                  {selected.map((slug) => {
                    const key = `${slug}|${issue.slug}`;
                    const position = byKey.get(key);
                    return (
                      <td key={slug} className="wrap-anywhere max-lg:block max-lg:py-1.5 lg:px-2 lg:py-4">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="lg:hidden">{nameOf(slug)}</span>
                          {position ? (
                            <button
                              type="button"
                              className="shrink-0 text-left text-[13px] font-medium text-primary underline-offset-2 hover:underline"
                              aria-expanded={open === key}
                              onClick={() => setOpen(open === key ? null : key)}
                            >
                              {SHORT[position.stance]}
                              <span className="sr-only"> · {nameOf(slug)} · {issue.name}</span>
                            </button>
                          ) : (
                            <span className="text-muted-foreground">
                              <span aria-hidden="true">—</span><span className="sr-only">No documented position</span>
                            </span>
                          )}
                        </div>
                        {position && open === key && (
                          <div className="mt-2 space-y-2 text-[13px] leading-5">
                            <p className="text-muted-foreground">{position.date}</p>
                            <p>{position.summary}</p>
                            {position.quote && <blockquote className="italic">“{position.quote}”</blockquote>}
                            <Sources sources={position.sources} />
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

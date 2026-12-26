"use client";

import { useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Pill } from "@/components/ui-bits";
import { Sources } from "@/components/sources";
import { Input } from "@/components/ui/input";
import type { Issue, Position } from "@/lib/evidence";

type Org = { slug: string; name: string; count: number };

const DEFAULT = ["openai", "anthropic", "google", "meta-platforms", "microsoft", "nvidia"];

function tone(stance: Position["stance"]) {
  if (stance === "support") return "good" as const;
  if (stance === "oppose") return "bad" as const;
  return "info" as const;
}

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
  initialSelected,
  compact = false,
}: {
  orgs: Org[];
  issues: Issue[];
  positions: Position[];
  initialSelected?: string[];
  compact?: boolean;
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
    if (fromUrl && fromUrl.length) return fromUrl;
    if (initialSelected?.length) return initialSelected.filter((slug) => available.has(slug));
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
    if (compact || pathname !== "/compare") return;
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
      {compact ? null : (
        <div className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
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
                className="rounded-md border border-foreground bg-foreground px-2 py-1 text-xs font-medium text-background"
              >
                {nameOf(slug)} ×
              </button>
            ))}
          </div>
        </div>
      )}

      {selected.length === 0 ? (
        <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          Choose two or more organizations to compare.
        </p>
      ) : visibleIssues.length === 0 ? (
        <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          No documented disagreements in this selection. Missing evidence is not treated as disagreement.
        </p>
      ) : (
        <>
        <div className="space-y-3 md:hidden">
          {visibleIssues.map((issue) => {
            const cells = selected.map((slug) => ({ slug, position: byKey.get(`${slug}|${issue.slug}`) }));
            const stances = new Set(cells.filter((c) => c.position).map((c) => c.position!.stance));
            const disagree = documentedDisagree(stances);
            return (
              <section key={issue.slug} className="rounded-xl border p-3">
                <p className="font-medium">{issue.name}</p>
                <p className="text-xs text-muted-foreground">{issue.proposition}</p>
                {disagree ? <p className="mt-1 text-xs font-semibold text-foreground">Selected organizations disagree</p> : null}
                <ul className="mt-2 divide-y">
                  {cells.map(({ slug, position }) => {
                    const key = `${slug}|${issue.slug}`;
                    return (
                      <li key={slug} className="py-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium">{nameOf(slug)}</span>
                          {position ? (
                            <button type="button" onClick={() => setOpen(open === key ? null : key)}>
                              <Pill tone={tone(position.stance)}>{SHORT[position.stance]}</Pill>
                            </button>
                          ) : (
                            <span className="text-xs text-muted-foreground">No documented position</span>
                          )}
                        </div>
                        {position && open === key ? (
                          <div className="mt-2 space-y-1.5">
                            <p className="text-xs text-muted-foreground">{position.date}</p>
                            <p className="text-sm leading-6">{position.summary}</p>
                            {position.quote ? <p className="text-sm leading-6 italic">&ldquo;{position.quote}&rdquo;</p> : null}
                            <Sources sources={position.sources} />
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
        <div className="hidden overflow-x-auto rounded-xl border md:block">
          <table className="w-full min-w-[640px] table-fixed text-sm">
            <colgroup>
              <col className="w-36 sm:w-52" />
              {selected.map((slug) => (
                <col key={slug} className="w-36" />
              ))}
            </colgroup>
            <thead>
              <tr className="border-b bg-muted/40 text-left">
                <th className="sticky left-0 z-10 w-36 bg-muted px-3 py-2 font-semibold sm:w-52">Issue</th>
                {selected.map((slug) => (
                  <th key={slug} className="px-3 py-2 font-semibold whitespace-nowrap">
                    {nameOf(slug)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleIssues.map((issue) => {
                const cells = selected.map((slug) => byKey.get(`${slug}|${issue.slug}`));
                const stances = new Set(cells.filter(Boolean).map((p) => p!.stance));
                const disagree = documentedDisagree(stances);
                return (
                  <tr key={issue.slug} className="border-b align-top last:border-0">
                    <td className="sticky left-0 z-10 w-36 bg-background px-3 py-2 sm:w-52">
                      <p className="font-medium">{issue.name}</p>
                      <p className="text-xs text-muted-foreground">{issue.proposition}</p>
                      {disagree ? <p className="mt-1 text-xs font-semibold text-foreground">Selected organizations disagree</p> : null}
                    </td>
                    {cells.map((position, index) => {
                      const slug = selected[index];
                      const key = `${slug}|${issue.slug}`;
                      if (!position) {
                        return (
                          <td key={slug} className="px-3 py-2 text-xs text-muted-foreground">
                            No documented position
                          </td>
                        );
                      }
                      return (
                        <td key={slug} className="px-3 py-2">
                          <button type="button" onClick={() => setOpen(open === key ? null : key)} className="text-left">
                            <Pill tone={tone(position.stance)}>{SHORT[position.stance]}</Pill>
                            <span className="mt-1 block text-xs text-muted-foreground">{position.date}</span>
                          </button>
                          {open === key ? (
                            <div className="mt-2 max-w-xs space-y-1.5">
                              <p className="text-xs leading-5">{position.summary}</p>
                              {position.quote ? <p className="text-xs leading-5 italic">&ldquo;{position.quote}&rdquo;</p> : null}
                              <Sources sources={position.sources} />
                            </div>
                          ) : null}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </>
      )}
    </div>
  );
}

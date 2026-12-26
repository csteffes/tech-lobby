"use client";

import { useMemo, useState } from "react";
import { Pill } from "@/components/ui-bits";
import { Sources } from "@/components/sources";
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

export function CompareBoard({ orgs, issues, positions }: { orgs: Org[]; issues: Issue[]; positions: Position[] }) {
  const available = useMemo(() => new Set(orgs.map((o) => o.slug)), [orgs]);
  const [selected, setSelected] = useState<string[]>(DEFAULT.filter((slug) => available.has(slug)));
  const [open, setOpen] = useState<string | null>(null);

  const byKey = useMemo(() => {
    const map = new Map<string, Position>();
    for (const p of positions) map.set(`${p.entity}|${p.issue}`, p);
    return map;
  }, [positions]);

  const toggle = (slug: string) =>
    setSelected((current) => (current.includes(slug) ? current.filter((s) => s !== slug) : [...current, slug]));

  const nameOf = (slug: string) => orgs.find((o) => o.slug === slug)?.name ?? slug;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {orgs.map((org) => {
          const on = selected.includes(org.slug);
          return (
            <button
              key={org.slug}
              type="button"
              onClick={() => toggle(org.slug)}
              aria-pressed={on}
              className={
                on
                  ? "rounded-md border border-foreground bg-foreground px-2 py-1 text-xs font-medium text-background"
                  : "rounded-md border border-border px-2 py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
              }
            >
              {org.name}
            </button>
          );
        })}
      </div>

      {selected.length === 0 ? (
        <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          Choose two or more organizations to compare.
        </p>
      ) : (
        <>
        <div className="space-y-3 md:hidden">
          {issues.map((issue) => {
            const cells = selected.map((slug) => ({ slug, position: byKey.get(`${slug}|${issue.slug}`) }));
            const stances = new Set(cells.filter((c) => c.position).map((c) => c.position!.stance));
            const disagree = stances.has("support") && stances.has("oppose");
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
              {issues.map((issue) => {
                const cells = selected.map((slug) => byKey.get(`${slug}|${issue.slug}`));
                const stances = new Set(cells.filter(Boolean).map((p) => p!.stance));
                const disagree = stances.has("support") && stances.has("oppose");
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

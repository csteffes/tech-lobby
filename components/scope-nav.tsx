import Link from "next/link";
import { SCOPE_OPTIONS, type ScopeId } from "@/lib/format";
import { buildHref } from "@/lib/snapshot";

export function ScopeNav({
  scope,
  periodId,
  basePath,
}: {
  scope: ScopeId;
  periodId?: string;
  basePath: string;
}) {
  return (
    <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-muted/60 p-1">
      {SCOPE_OPTIONS.map((option) => {
        const active = option.id === scope;
        return (
          <Link
            key={option.id}
            href={buildHref(basePath, { period: periodId, scope: option.id })}
            title={option.description}
            className={
              active
                ? "rounded-lg bg-card px-3 py-1.5 text-xs font-medium text-foreground shadow-xs whitespace-nowrap"
                : "rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground whitespace-nowrap"
            }
          >
            {option.label}
          </Link>
        );
      })}
    </div>
  );
}

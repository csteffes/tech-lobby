import Link from "next/link";
import type { ScopeId } from "@/lib/format";
import { buildHref, snapshot } from "@/lib/snapshot";

export function PeriodNav({
  periodId,
  basePath,
  scope = "tech-company",
}: {
  periodId: string;
  basePath: string;
  scope?: ScopeId;
}) {
  if (snapshot.periods.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2">
      {snapshot.periods.map((period) => {
        const active = period.id === periodId;
        const href = buildHref(basePath, { period: period.id, scope });
        return (
          <Link
            key={period.id}
            href={href}
            className={
              active
                ? "border-b-2 border-foreground pb-1 text-sm font-semibold whitespace-nowrap text-foreground"
                : "border-b-2 border-transparent pb-1 text-sm font-semibold whitespace-nowrap text-muted-foreground hover:text-foreground"
            }
          >
            {period.label}
          </Link>
        );
      })}
    </div>
  );
}

import Link from "next/link";
import { ScrollRow } from "@/components/scroll-row";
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
    <ScrollRow>
      {snapshot.periods.map((period) => {
        const active = period.id === periodId;
        const href = buildHref(basePath, { period: period.id, scope });
        return (
          <Link
            key={period.id}
            href={href}
            className={
              active
                ? "border-b-2 border-foreground py-2 text-sm font-semibold whitespace-nowrap text-foreground"
                : "border-b-2 border-transparent py-2 text-sm font-semibold whitespace-nowrap text-muted-foreground hover:text-foreground"
            }
          >
            <span className="sm:hidden">{period.label.replace("20", "")}</span>
            <span className="hidden sm:inline">{period.label}</span>
          </Link>
        );
      })}
    </ScrollRow>
  );
}

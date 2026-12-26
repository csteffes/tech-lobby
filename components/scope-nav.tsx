import Link from "next/link";
import { ScrollRow } from "@/components/scroll-row";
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
    <ScrollRow wrap>
      {SCOPE_OPTIONS.map((option) => {
        const active = option.id === scope;
        return (
          <Link
            key={option.id}
            href={buildHref(basePath, { period: periodId, scope: option.id })}
            title={option.description}
            className={
              active
                ? "border-b-2 border-primary py-2 text-sm font-medium whitespace-nowrap text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
                : "border-b-2 border-transparent py-2 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/40"
            }
          >
            {option.label}
          </Link>
        );
      })}
    </ScrollRow>
  );
}

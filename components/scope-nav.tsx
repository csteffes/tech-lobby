import Link from "next/link";
import { ScrollRow } from "@/components/scroll-row";
import { SCOPE_OPTIONS, type ScopeId } from "@/lib/format";
import { buildHref } from "@/lib/snapshot";

export function ScopeNav({
  scope,
  periodId,
  basePath,
  extra,
}: {
  scope: ScopeId;
  periodId?: string;
  basePath: string;
  extra?: Record<string, string | undefined>;
}) {
  return (
    <ScrollRow wrap>
      {SCOPE_OPTIONS.map((option) => {
        const active = option.id === scope;
        const href = (() => {
          const base = buildHref(basePath, { period: periodId, scope: option.id });
          if (!extra) return base;
          const url = new URL(base, "http://lobbied.local");
          for (const [key, value] of Object.entries(extra)) {
            if (value) url.searchParams.set(key, value);
          }
          const qs = url.searchParams.toString();
          return qs ? `${basePath}?${qs}` : basePath;
        })();
        return (
          <Link
            key={option.id}
            href={href}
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

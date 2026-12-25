import Link from "next/link";
import { snapshot } from "@/lib/snapshot";

export function PeriodNav({
  periodId,
  basePath,
}: {
  periodId: string;
  basePath: string;
}) {
  if (snapshot.periods.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {snapshot.periods.map((period) => {
        const active = period.id === periodId;
        const href = `${basePath}?period=${period.id}`;
        return (
          <Link
            key={period.id}
            href={href}
            className={
              active
                ? "rounded-full bg-primary px-3 py-1.5 text-sm whitespace-nowrap text-primary-foreground"
                : "rounded-full bg-muted px-3 py-1.5 text-sm whitespace-nowrap text-muted-foreground hover:text-foreground"
            }
          >
            {period.label}
          </Link>
        );
      })}
    </div>
  );
}

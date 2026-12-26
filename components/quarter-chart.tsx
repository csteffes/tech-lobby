import Link from "next/link";
import { formatCompactMoney } from "@/lib/format";
import { cn } from "cn";

export type QuarterPoint = {
  periodId: string;
  label: string;
  amount: number;
  href: string;
};

export function QuarterChart({
  values,
  selectedPeriodId,
}: {
  values: QuarterPoint[];
  selectedPeriodId: string;
}) {
  const max = Math.max(...values.map((value) => value.amount), 1);

  if (values.length === 0) {
    return <p className="text-sm text-muted-foreground">No quarterly totals are available yet.</p>;
  }

  return (
    <div className="flex h-56 items-end gap-1.5 sm:h-64 sm:gap-2">
      {values.map((point) => {
        const selected = point.periodId === selectedPeriodId;
        const height = point.amount > 0 ? Math.max(8, (point.amount / max) * 100) : 3;
        return (
          <Link
            key={point.periodId}
            href={point.href}
            aria-current={selected ? "true" : undefined}
            aria-label={`${point.label}: ${formatCompactMoney(point.amount)}`}
            className="group flex min-w-0 flex-1 flex-col items-center gap-1.5 rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
          >
            <span
              className={cn(
                "text-[10px] tabular-nums sm:text-xs",
                selected ? "font-semibold text-foreground" : "font-medium text-muted-foreground",
              )}
            >
              {point.amount > 0 ? formatCompactMoney(point.amount) : "$0"}
            </span>
            <span className="flex h-36 w-full items-end sm:h-44">
              <span
                className={cn(
                  "w-full rounded-t-sm transition-colors",
                  selected ? "bg-primary" : "bg-primary/30 group-hover:bg-primary/50",
                )}
                style={{ height: `${height}%` }}
              />
            </span>
            <span className={cn("text-[11px] sm:text-xs", selected ? "font-medium text-foreground" : "text-muted-foreground")}>
              {point.label.replace("20", "")}
            </span>
          </Link>
        );
      })}
    </div>
  );
}

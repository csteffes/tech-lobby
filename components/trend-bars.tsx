import Link from "next/link";
import { formatCompactMoney, formatMoney } from "@/lib/format";

export type TrendPoint = {
  periodId: string;
  label: string;
  amount: number | null;
  href?: string;
  inRange?: boolean;
};

export function TrendBars({
  values,
  selectedPeriodId,
  color,
  showValues = false,
}: {
  values: TrendPoint[];
  selectedPeriodId?: string;
  color?: string;
  showValues?: boolean;
}) {
  const max = Math.max(...values.map((value) => value.amount ?? 0), 1);

  if (values.length === 0) {
    return <p className="text-sm text-muted-foreground">No quarterly totals are available yet.</p>;
  }

  return (
    <div className="@container">
      <div className="flex items-end gap-1 sm:gap-2.5">
        {values.map((point) => {
          const isSelected = point.inRange || point.periodId === selectedPeriodId;
          const pct = ((point.amount ?? 0) / max) * 100;
          const label = point.amount === null ? "No matching report" : formatMoney(point.amount);
          const title = `${point.label} · ${label}`;
          const style = "flex min-w-0 flex-1 flex-col items-center gap-1.5";
          const bar = (
            <>
              <span className="sr-only">{point.label} · {label}</span>
              {showValues ? (
                <span
                  aria-hidden
                  className={`text-[clamp(0.53rem,2.65cqw,0.75rem)] tabular-nums ${isSelected ? "font-semibold" : "text-muted-foreground"}`}
                >
                  {point.amount === null ? "—" : formatCompactMoney(point.amount)}
                </span>
              ) : null}
              <div className="flex h-28 w-full max-w-24 items-end border-b border-border sm:h-32">
                <div
                  className={`w-full rounded-t-sm group-hover:bg-primary group-focus-visible:bg-primary ${isSelected ? "bg-primary" : "bg-primary/30"}`}
                  style={{
                    height: `${pct}%`,
                    ...(color ? { backgroundColor: color, opacity: isSelected ? 1 : 0.42 } : {}),
                  }}
                />
              </div>
              <span aria-hidden className={`whitespace-nowrap text-[10px] sm:text-xs ${isSelected ? "font-medium" : "text-muted-foreground"}`}>
                {point.label.replace(" 20", " ’")}
              </span>
            </>
          );
          return point.href ? (
            <Link key={point.periodId} href={point.href} scroll={false} prefetch={false}
              aria-label={title + (point.inRange ? ", in selected period" : "")}
              aria-current={point.periodId === selectedPeriodId ? "true" : undefined}
              className={style + " group hover:bg-secondary"} title={title}>{bar}</Link>
          ) : <div key={point.periodId} className={style} title={title}>{bar}</div>;
        })}
      </div>
    </div>
  );
}

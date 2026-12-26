import { formatCompactMoney } from "@/lib/format";

export type TrendPoint = {
  periodId: string;
  label: string;
  amount: number;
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
  const max = Math.max(...values.map((value) => value.amount), 1);

  if (values.length === 0) {
    return <p className="text-sm text-muted-foreground">No quarterly totals are available yet.</p>;
  }

  return (
    <div className="flex h-44 items-end gap-1.5 sm:h-48 sm:gap-2.5">
      {values.map((point) => {
        const isSelected = point.periodId === selectedPeriodId;
        const pct = point.amount > 0 ? Math.max(6, (point.amount / max) * 100) : 2;
        return (
          <div key={point.periodId} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
            {showValues ? (
              <span
                className={
                  isSelected
                    ? "text-[10px] font-semibold tabular-nums text-foreground sm:text-xs"
                    : "text-[10px] font-medium tabular-nums text-muted-foreground sm:text-xs"
                }
              >
                {point.amount > 0 ? formatCompactMoney(point.amount) : "$0"}
              </span>
            ) : null}
            <div className="flex h-28 w-full items-end sm:h-32">
              <div
                className={
                  color
                    ? "w-full rounded-t-md transition-opacity"
                    : isSelected
                      ? "w-full rounded-t-md bg-primary"
                      : "w-full rounded-t-md bg-primary/40"
                }
                style={{
                  height: `${pct}%`,
                  ...(color ? { backgroundColor: color, opacity: isSelected ? 1 : 0.42 } : {}),
                }}
                title={`${point.label}: ${formatCompactMoney(point.amount)}`}
              />
            </div>
            <span
              className={
                isSelected
                  ? "text-[11px] font-medium text-foreground sm:text-xs"
                  : "text-[11px] text-muted-foreground sm:text-xs"
              }
            >
              {point.label.replace("20", "")}
            </span>
          </div>
        );
      })}
    </div>
  );
}

import { formatCompactMoney, snapshot, totalFor } from "@/lib/snapshot";

export function TrendBars({
  categoryId,
  selectedPeriodId,
}: {
  categoryId: string;
  selectedPeriodId?: string;
}) {
  const values = snapshot.periods.map((period) => ({
    period,
    amount: totalFor(categoryId, period.id)?.amount ?? 0,
  }));
  const max = Math.max(...values.map((value) => value.amount), 1);

  if (values.length === 0) {
    return <p className="text-sm text-muted-foreground">No quarterly totals are available yet.</p>;
  }

  return (
    <div className="flex h-40 items-end gap-2">
      {values.map(({ period, amount }) => (
        <div key={period.id} className="flex min-w-0 flex-1 flex-col items-center gap-2">
          <div className="flex h-28 w-full items-end">
            <div
              className={
                period.id === selectedPeriodId
                  ? "w-full rounded-t-md bg-primary"
                  : "w-full rounded-t-md bg-primary/45"
              }
              style={{ height: `${Math.max(4, (amount / max) * 100)}%` }}
              title={`${period.label}: ${formatCompactMoney(amount)}`}
            />
          </div>
          <span className="text-[11px] text-muted-foreground">{period.label.replace("20", "")}</span>
        </div>
      ))}
    </div>
  );
}

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { TrendBars } from "@/components/trend-bars";
import type { Chamber } from "@/lib/directory";
import { withQuery } from "@/lib/query";
import { snapshot } from "@/lib/snapshot";
import type { TrendBoard } from "@/lib/trends";

/** Arrows move the comparison window. A bar opens that quarter by itself. */
export function QuarterChart({ board, chamber }: { board: TrendBoard; chamber: Chamber }) {
  const { scope, periodId, currentPeriodIds, window, series } = board;
  const end = snapshot.periods.findIndex(p => p.id === periodId);

  function arrow(offset: -1 | 1) {
    const index = end + offset;
    const target = window === "trailing4" && index < 3 ? undefined : snapshot.periods[index];
    const Icon = offset === -1 ? ChevronLeft : ChevronRight;
    const label = offset === -1 ? "Previous quarter" : "Next quarter";
    const style = "grid size-11 place-items-center rounded-md";
    return target ? (
      <Link aria-label={label} title={target.label} scroll={false}
        href={withQuery("/trends", { period: target.id, scope, chamber, window })}
        className={style + " hover:bg-secondary hover:text-primary"}>
        <Icon size={18} aria-hidden />
      </Link>
    ) : (
      <span aria-disabled="true" role="link" aria-label={label} className={style + " opacity-25"}>
        <Icon size={18} aria-hidden />
      </span>
    );
  }

  return (
    <section aria-label="Quarterly totals" className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-1">
        <h3 className="text-sm font-medium">Quarterly totals</h3>
        <nav aria-label="Ending quarter" className="flex items-center text-[13px] font-semibold">
          {arrow(-1)}
          <span aria-live="polite">{snapshot.periods[end].label}</span>
          {arrow(1)}
        </nav>
      </div>
      <TrendBars values={series.map(point => ({
        ...point,
        inRange: currentPeriodIds.includes(point.periodId),
        href: withQuery("/trends", { period: point.periodId, scope, chamber, window: "qoq" }),
      }))} selectedPeriodId={periodId} showValues />
      <p className="text-xs text-muted-foreground">Select a bar to view that quarter alone.</p>
    </section>
  );
}

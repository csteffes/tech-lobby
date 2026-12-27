import Link from "next/link";
import { formatMoney, type ScopeId } from "@/lib/format";
import { scopeParam, withQuery } from "@/lib/query";

export function QuarterChart({ points, period, scope }: {
  points: { id: string; year: number; amount: number; inRange: boolean }[];
  period: string;
  scope: ScopeId;
}) {
  const maximum = Math.max(1, ...points.map((point) => point.amount));
  return (
    <div role="group" aria-label="Quarterly totals" className="mt-2 -mx-[3px] mb-3 flex h-[104px] min-[696px]:mt-3.5 min-[696px]:h-[124px]">
      {points.map(({ id, year, amount, inRange }) => {
        const quarter = `Q${id.slice(-1)}`;
        const label = `${quarter} ${year}, ${formatMoney(amount)}`;
        return (
          <Link
            href={withQuery("/", { period: id, scope: scopeParam(scope) })}
            key={id}
            scroll={false}
            aria-label={label + (inRange ? ", included in the last 4 quarters" : "")}
            aria-current={!inRange && id === period ? "true" : undefined}
            data-active={inRange || id === period ? "" : undefined}
            title={label}
            className="group flex min-w-0 flex-1 flex-col justify-end gap-1 text-center text-[11px] text-muted-foreground data-active:font-bold data-active:text-foreground"
          >
            <span
              className="mx-[3px] shrink-0 rounded-t-[3px] bg-[#bcd0ff] group-hover:bg-primary group-focus-visible:bg-primary group-data-active:bg-primary"
              style={{ height: `${80 * amount / maximum}%` }}
            />
            <span className="leading-tight">{quarter} <span className="max-[366px]:block min-[696px]:max-[831px]:block">’{String(year).slice(-2)}</span></span>
          </Link>
        );
      })}
    </div>
  );
}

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
    <div role="group" aria-label="Quarterly totals" className="-mx-[3px] flex h-[78px] min-w-0 max-w-[65%] flex-1 sm:h-[86px]">
      {points.map(({ id, year, amount, inRange }) => {
        const quarter = `Q${id.slice(-1)}`;
        const label = `${quarter} ${year}, ${formatMoney(amount)}`;
        const shortYear = "’" + String(year).slice(-2);
        return (
          <Link
            href={withQuery("/", { period: id, scope: scopeParam(scope) })}
            key={id}
            scroll={false}
            aria-label={`${quarter} ${shortYear}, ${formatMoney(amount)}` + (inRange ? ", included in the last 4 quarters" : "")}
            aria-current={!inRange && id === period ? "true" : undefined}
            data-active={inRange || id === period ? "" : undefined}
            title={label}
            className="group flex min-w-0 flex-1 flex-col justify-end gap-1 text-center text-[10px] min-[365px]:text-[11px] text-muted-foreground data-active:font-bold data-active:text-foreground"
          >
            <span className="mx-[2px] flex min-h-0 flex-1 items-end sm:mx-[3px]">
              <span
                className="w-full rounded-t-[3px] bg-[#bcd0ff] group-hover:bg-primary group-focus-visible:bg-primary group-data-active:bg-primary"
                style={{ height: `${100 * amount / maximum}%` }}
              />
            </span>
            <span className="leading-tight">{quarter} <span className="block min-[600px]:inline min-[960px]:max-[1150px]:block">{shortYear}</span></span>
          </Link>
        );
      })}
    </div>
  );
}

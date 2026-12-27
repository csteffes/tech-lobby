"use client";

import { useId, useState } from "react";
import { Chart, Dashboard, Ranking } from "@/components/dashboard";
import { CompanyLogo } from "@/components/company-logo";
import type { CompanyDashboardData } from "@/lib/company-dashboard";
import { formatCompactMoney, formatMoney, formatRankedMoney } from "@/lib/format";
import { withQuery } from "@/lib/query";

type Props = {
  data: CompanyDashboardData;
  context: { period: string; scope: string; chamber: string; window?: string; sort?: string };
  range: string;
  select: (period: string) => void;
};

export function CompanyDashboard({ data, context, range, select }: Props) {
  const { trend, growth, total, count } = data;
  const [drops, setDrops] = useState(false);
  const gradient = useId();
  const amounts = trend.flatMap((point) => point.amount == null ? [] : [point.amount]);
  const min = Math.min(...amounts);
  const max = Math.max(...amounts);
  const step = Math.pow(10, Math.floor(Math.log10(Math.max(1, max - min, max * .1))));
  const low = Math.max(0, Math.floor(min / step) * step - step / 2);
  const high = Math.ceil(max / step) * step + step / 2;
  const x = (i: number) => (i + .5) * 100 / trend.length;
  const y = (value: number) => 100 * (high - value) / (high - low);
  // Leave gaps for quarters without a disclosed amount.
  const segments: string[][] = [[]];
  trend.forEach(({ amount }, i) => {
    if (amount == null) segments.push([]);
    else segments[segments.length - 1].push(`${x(i)},${y(amount)}`);
  });
  // The selected range can span four quarters. Movers always compare its final two.
  const end = trend.findIndex((p) => p.id === context.period);
  const scope = { "tech-company": "Tech", "tech-association": "Trade groups", "tech-all": "Tech + trade groups", all: "All organizations" }[context.scope];
  const chamber = { house: "House", senate: "Senate", congress: "Congress", any: "All contacts" }[context.chamber];
  return (
    <Dashboard chartLabel="Quarterly trend and biggest changes" context={`${scope} · ${chamber} · ${range}`} metrics={[
      { label: "All issues", value: total == null ? "—" : formatCompactMoney(total), detail: formatMoney(total) },
      { label: "Organizations", value: count.toLocaleString("en-US") },
      { label: context.window ? "Last quarter vs last year" : "vs Q" + context.period.slice(-1) + " " + (Number(context.period.slice(0, 4)) - 1),
        value: growth == null ? "—" : `${growth > 0 ? "+" : ""}${growth.toFixed(1)}%`,
        detail: growth == null ? "No prior-year comparison" : "Same quarter last year" },
    ]}>
      <Chart title="Quarterly spending" unit="All issues"
        figures={trend.map((point) => ({ name: point.label, detail: formatMoney(point.amount) }))}>
        {amounts.length ? <div className="dash-plot dash-trend">
          {[high, (high + low) / 2, low].map((tick) => (
            <span key={tick} className="dash-grid" aria-hidden style={{ top: y(tick) + "%" }}>
              <span>{formatCompactMoney(tick)}</span>
            </span>
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="var(--chart-1)" stopOpacity=".22" />
              <stop offset="1" stopColor="var(--chart-1)" stopOpacity=".015" />
            </linearGradient></defs>
            {segments.filter((s) => s.length > 1).map((segment) => (
              <g key={segment[0]}>
                <polygon points={`${segment[0].split(",")[0]},100 ${segment.join(" ")} ${segment[segment.length - 1].split(",")[0]},100`} fill={`url(#${gradient})`} />
                <polyline points={segment.join(" ")} stroke="var(--primary)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" fill="none" />
              </g>
            ))}
          </svg>
          {trend.map((point) => (
            <button key={point.id} type="button" aria-pressed={point.selected}
              aria-label={point.id.slice(-2).toUpperCase() + " ’" + point.id.slice(2, 4) + ", " + formatMoney(point.amount)} data-tip={formatMoney(point.amount)}
              onClick={() => select(point.id)}>
              {point.amount !== null && <span className="dash-dot" style={{ top: y(point.amount) + "%" }} />}
              <span className="dash-quarter">{point.id.slice(-2).toUpperCase()} ’{point.id.slice(2, 4)}</span>
            </button>
          ))}
        </div> : <p className="dash-empty">No reported amounts.</p>}
      </Chart>
      <div className="dash-chart">
        <Ranking title={drops ? "Biggest decreases" : "Biggest increases"}
          unit={end > 0 ? trend[end].label + " vs " + trend[end - 1].label : "First quarter"}
          empty="No comparable changes in this direction."
          rows={(drops ? data.decreases : data.increases).map(({ slug, name, delta }) => ({
            key: slug, name, mark: <CompanyLogo slug={slug} name={name} />,
            value: Math.abs(delta), display: (delta > 0 ? "+" : "") + formatRankedMoney(delta),
            detail: `${name} ${delta > 0 ? "+" : ""}${formatMoney(delta)}`,
            href: withQuery(`/companies/${slug}`, context),
          }))} />
        {end > 0 && <button type="button" onClick={() => setDrops(!drops)}
          className="min-h-11 text-[13px] font-medium text-primary hover:underline">
          {drops ? "Show biggest increases" : "Show biggest decreases"}
        </button>}
      </div>
    </Dashboard>
  );
}

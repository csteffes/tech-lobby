"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { withQuery } from "@/lib/query";
import { Delta } from "@/components/delta";
import { formatCompactMoney, formatMoney, type Period } from "@/lib/format";

export type CompanyTrendSeries = {
  slug: string;
  name: string;
  color: string;
  points: {
    periodId: string;
    label: string;
    amount: number;
    reported: boolean;
    qoqPct?: number | null;
  }[];
};

export function CompanyTrendsChart({
  periods,
  series,
  selectedPeriodId,
  chamber = "any",
  scope = "tech-company",
}: {
  periods: Period[];
  series: CompanyTrendSeries[];
  selectedPeriodId: string;
  chamber?: string;
  scope?: string;
}) {
  const [focusedSlug, setFocusedSlug] = useState<string | null>(null);
  const [hoveredPeriodIdx, setHoveredPeriodIdx] = useState<number | null>(null);
  const [activeSlug, setActiveSlug] = useState<string | null>(null);
  const [plotWidth, setPlotWidth] = useState(720);
  const [pinnedIndex, setPinnedIndex] = useState<number | null>(null);
  const plotRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = plotRef.current;
    if (!el) return;
    const update = () => setPlotWidth(Math.max(280, Math.round(el.clientWidth)));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const compact = plotWidth < 560;
  const viewW = plotWidth;
  const viewH = compact ? 215 : 240;
  const padL = compact ? 40 : 52;
  const padR = compact ? 8 : 16;
  const padT = 12;
  const padB = 30;
  const axisSize = compact ? 10 : 12;

  const activeIdx =
    hoveredPeriodIdx ?? pinnedIndex ??
    Math.max(
      0,
      periods.findIndex((period) => period.id === selectedPeriodId),
    );
  const activePeriod = periods[activeIdx] ?? periods[periods.length - 1];

  const { yMax, ticks } = useMemo(() => {
    const maxAmount = Math.max(...series.flatMap((item) => item.points.map((point) => point.amount)), 1);
    const tickCount = 4;
    const step = Math.ceil(maxAmount / tickCount / 500_000) * 500_000;
    const maxVal = step * tickCount;
    return {
      yMax: maxVal,
      ticks: Array.from({ length: tickCount + 1 }, (_, index) => step * index),
    };
  }, [series]);

  const innerW = viewW - padL - padR;
  const innerH = viewH - padT - padB;
  const xFor = (idx: number) =>
    periods.length <= 1 ? padL + innerW / 2 : padL + (idx / (periods.length - 1)) * innerW;
  const yFor = (val: number) => padT + innerH - (val / Math.max(yMax, 1)) * innerH;

  const company = series.find((item) => item.slug === (focusedSlug ?? activeSlug)) ??
    series.reduce<CompanyTrendSeries | undefined>((top, item) =>
      (item.points[activeIdx]?.amount ?? 0) > (top?.points[activeIdx]?.amount ?? -1) ? item : top, undefined);
  const point = company?.points[activeIdx];

  return (
    <div className="space-y-3">
      <div ref={plotRef} className="w-full">
        <svg
          viewBox={`0 0 ${viewW} ${viewH}`}
          width={viewW}
          height={viewH}
          className="h-auto w-full select-none"
          role="img"
          aria-label="Quarterly lobbying totals for major companies"
          onMouseLeave={() => setHoveredPeriodIdx(null)}
        >
          {ticks.map((tick, idx) => {
            const y = yFor(tick);
            return (
              <g key={idx}>
                <line
                  x1={padL}
                  x2={viewW - padR}
                  y1={y}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity={0.1}
                />
                <text
                  x={padL - 6}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="currentColor"
                  className="fill-muted-foreground"
                  fontSize={axisSize}
                >
                  {formatCompactMoney(tick)}
                </text>
              </g>
            );
          })}

          <line
            x1={xFor(activeIdx)}
            x2={xFor(activeIdx)}
            y1={padT}
            y2={viewH - padB}
            stroke="currentColor"
            strokeOpacity={0.18}
          />

          {series.map((company) => {
            const isDimmed = focusedSlug !== null && focusedSlug !== company.slug;
            const isFocused = focusedSlug === company.slug;
            let started = false;
            const pathD = company.points
              .map((point, idx) => {
                if (!point.reported) {
                  started = false;
                  return "";
                }
                const command = started ? "L" : "M";
                started = true;
                return `${command} ${xFor(idx).toFixed(1)} ${yFor(point.amount).toFixed(1)}`;
              })
              .filter(Boolean)
              .join(" ");
            return (
              <g
                key={company.slug}
                style={{ opacity: isDimmed ? 0.14 : 1 }}
                className="transition-opacity"
              >
                <path
                  d={pathD}
                  fill="none"
                  stroke={company.color}
                  strokeWidth={isFocused ? 3 : 2.1}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {company.points.map((point, idx) =>
                  point.reported ? (
                  <circle
                    key={point.periodId}
                    cx={xFor(idx)}
                    cy={yFor(point.amount)}
                    r={idx === activeIdx ? (isFocused ? 4.5 : 3.6) : 2.4}
                    fill={company.color}
                    stroke="#ffffff"
                    strokeWidth={idx === activeIdx ? 1.5 : 0.8}
                  />
                  ) : null,
                )}
              </g>
            );
          })}

          {periods.map((period, idx) => {
            const x = xFor(idx);
            const colW = periods.length > 1 ? innerW / (periods.length - 1) : innerW;
            return (
              <g key={period.id}>
                <text
                  x={x}
                  y={viewH - 8}
                  textAnchor={idx === 0 ? "start" : idx === periods.length - 1 ? "end" : "middle"}
                  fill="currentColor"
                  className={idx === activeIdx ? "fill-foreground" : "fill-muted-foreground"}
                  fontSize={axisSize}
                  fontWeight={idx === activeIdx ? 600 : 500}
                >
                  {compact ? period.label.replace("20", "").replace(" ", "") : period.label.replace("20", "")}
                </text>
                <rect
                  x={Math.max(padL - 8, x - colW / 2)}
                  y={padT}
                  width={colW}
                  height={innerH + padB}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredPeriodIdx(idx)}
                  onClick={() => setPinnedIndex(idx)}
                />
              </g>
            );
          })}
        </svg>
      </div>

      <ul className="grid grid-cols-3 gap-x-2 sm:grid-cols-4">
        {series.map((company) => {
          const isSelected = focusedSlug === company.slug;
          return (
            <li key={company.slug}>
              <button
                type="button"
                onClick={() => {
                  setFocusedSlug(isSelected ? null : company.slug);
                  setActiveSlug(company.slug);
                }}
                onMouseEnter={() => setActiveSlug(company.slug)}
                onFocus={() => setActiveSlug(company.slug)}
                aria-pressed={isSelected}
                className={
                  isSelected
                    ? "inline-flex items-center gap-1.5 border-b-2 border-foreground py-2 text-sm font-medium text-foreground"
                    : "inline-flex items-center gap-1.5 border-b-2 border-transparent py-2 text-sm text-muted-foreground hover:text-foreground"
                }
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: company.color }} />
                {company.name}
              </button>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <select
          aria-label="Inspect chart quarter"
          value={activeIdx}
          className="h-9 rounded-md border border-input bg-background px-1.5"
          onChange={(event) => {
            setHoveredPeriodIdx(null);
            setPinnedIndex(Number(event.target.value));
          }}
        >
          {periods.map((period, idx) => <option key={period.id} value={idx}>{period.label}</option>)}
        </select>
        {company ? (
          <p className="text-muted-foreground">
            <Link href={withQuery(`/companies/${company.slug}`, { period: activePeriod?.id, scope, chamber })}
              className="font-medium text-primary hover:underline">{company.name}</Link>
            {" · "}{point?.reported ? formatMoney(point.amount) : "No matching filing"}
            {point?.qoqPct != null && activeIdx > 0 ? <> · <Delta pct={point.qoqPct} /> vs {periods[activeIdx - 1].label}</> : null}
          </p>
        ) : null}
      </div>
    </div>
  );
}

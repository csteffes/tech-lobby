"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CompanyLogo } from "@/components/company-logo";
import { formatCompactMoney, formatSignedPct, type Period } from "@/lib/format";

export type CompanyTrendSeries = {
  slug: string;
  name: string;
  color: string;
  points: {
    periodId: string;
    label: string;
    amount: number;
  }[];
};

export function CompanyTrendsChart({
  periods,
  series,
  selectedPeriodId,
}: {
  periods: Period[];
  series: CompanyTrendSeries[];
  selectedPeriodId: string;
}) {
  const [focusedSlug, setFocusedSlug] = useState<string | null>(null);
  const [hoveredPeriodIdx, setHoveredPeriodIdx] = useState<number | null>(null);
  const [plotWidth, setPlotWidth] = useState(720);
  const chartRef = useRef<HTMLDivElement | null>(null);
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
  const viewH = compact ? 236 : 308;
  const padL = compact ? 40 : 52;
  const padR = compact ? 8 : 16;
  const padT = 12;
  const padB = 30;
  const axisSize = compact ? 10 : 12;

  const activeIdx =
    hoveredPeriodIdx ??
    Math.max(
      0,
      periods.findIndex((period) => period.id === selectedPeriodId),
    );
  const activePeriod = periods[activeIdx] ?? periods[periods.length - 1];

  const { yMax, ticks } = useMemo(() => {
    const maxAmount = Math.max(...series.flatMap((item) => item.points.map((point) => point.amount)), 1);
    const maxVal = maxAmount * 1.12;
    const tickCount = 4;
    const step = maxVal / tickCount;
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

  const rankedAtActive = useMemo(() => {
    return [...series].sort(
      (a, b) => (b.points[activeIdx]?.amount ?? 0) - (a.points[activeIdx]?.amount ?? 0),
    );
  }, [series, activeIdx]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Inspecting <span className="font-medium text-foreground">{activePeriod?.label}</span>
          {focusedSlug ? (
            <span className="hidden sm:inline"> · tap the active company again to show all</span>
          ) : (
            <span className="hidden sm:inline"> · tap a company to isolate its trend</span>
          )}
        </p>
        {focusedSlug ? (
          <Link
            href={`/companies/${focusedSlug}`}
            className="text-sm font-medium text-primary underline-offset-2 hover:underline"
          >
            Open company profile →
          </Link>
        ) : null}
      </div>

      <div ref={chartRef}>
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
              const pathD = company.points
                .map(
                  (point, idx) =>
                    `${idx === 0 ? "M" : "L"} ${xFor(idx).toFixed(1)} ${yFor(point.amount).toFixed(1)}`,
                )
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
                  {company.points.map((point, idx) => (
                    <circle
                      key={point.periodId}
                      cx={xFor(idx)}
                      cy={yFor(point.amount)}
                      r={idx === activeIdx ? (isFocused ? 4.5 : 3.6) : 2.4}
                      fill={company.color}
                      stroke="#ffffff"
                      strokeWidth={idx === activeIdx ? 1.5 : 0.8}
                    />
                  ))}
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
                    onClick={() => setHoveredPeriodIdx(idx)}
                  />
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {rankedAtActive.map((company) => {
          const point = company.points[activeIdx];
          const prior = activeIdx > 0 ? company.points[activeIdx - 1] : undefined;
          const qoqPct =
            prior && prior.amount > 0 && point
              ? ((point.amount - prior.amount) / prior.amount) * 100
              : null;
          const firstIdx = company.points.findIndex((item) => item.amount > 0);
          const first = firstIdx >= 0 ? company.points[firstIdx] : undefined;
          const sinceStartPct =
            first &&
            point &&
            firstIdx >= 0 &&
            activeIdx > firstIdx &&
            first.amount > 0
              ? ((point.amount - first.amount) / first.amount) * 100
              : null;
          const isSelected = focusedSlug === company.slug;
          const maxAmount = Math.max(...company.points.map((item) => item.amount), 1);

          return (
            <button
              key={company.slug}
              type="button"
              onClick={() => {
                setFocusedSlug(isSelected ? null : company.slug);
                chartRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
              }}
              aria-pressed={isSelected}
              className={
                isSelected
                  ? "flex min-h-[7.5rem] cursor-pointer flex-col gap-2 rounded-xl border border-foreground/30 bg-muted/70 px-2.5 py-2.5 text-left sm:px-3"
                  : "flex min-h-[7.5rem] cursor-pointer flex-col gap-2 rounded-xl border border-border/70 bg-card px-2.5 py-2.5 text-left hover:bg-muted/40 sm:px-3"
              }
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex min-w-0 items-center gap-1.5 sm:gap-2">
                  <CompanyLogo slug={company.slug} name={company.name} />
                  <span className="truncate text-sm font-medium text-foreground">{company.name}</span>
                </span>
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: company.color }}
                />
              </div>
              <div className="flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold tabular-nums text-foreground sm:text-base">
                    {point && point.amount > 0 ? formatCompactMoney(point.amount) : "No AI filing"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {qoqPct != null
                      ? `${formatSignedPct(qoqPct)} vs prior`
                      : point && point.amount > 0
                        ? "First AI quarter"
                        : first && activeIdx < firstIdx
                          ? "No AI filing yet"
                          : "No AI filing this quarter"}
                  </p>
                </div>
                <div className="flex h-7 w-12 items-end gap-0.5 sm:w-16">
                  {company.points.map((item) => (
                    <span
                      key={item.periodId}
                      className="flex-1 rounded-t-[2px]"
                      style={{
                        height: `${item.amount > 0 ? Math.max(14, (item.amount / maxAmount) * 100) : 6}%`,
                        backgroundColor: company.color,
                        opacity: item.periodId === activePeriod?.id ? 1 : 0.35,
                      }}
                    />
                  ))}
                </div>
              </div>
              {sinceStartPct != null ? (
                <p
                  className={
                    sinceStartPct >= 0
                      ? "text-xs font-medium text-emerald-700"
                      : "text-xs font-medium text-rose-700"
                  }
                >
                  {formatSignedPct(sinceStartPct)} since start
                </p>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

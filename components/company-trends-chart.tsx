"use client";

import { useMemo, useRef, useState } from "react";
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

const VIEW_W = 680;
const VIEW_H = 280;
const PAD_L = 58;
const PAD_R = 28;
const PAD_T = 16;
const PAD_B = 36;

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
  const chartRef = useRef<HTMLDivElement | null>(null);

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

  const innerW = VIEW_W - PAD_L - PAD_R;
  const innerH = VIEW_H - PAD_T - PAD_B;
  const xFor = (idx: number) =>
    periods.length <= 1 ? PAD_L + innerW / 2 : PAD_L + (idx / (periods.length - 1)) * innerW;
  const yFor = (val: number) => PAD_T + innerH - (val / Math.max(yMax, 1)) * innerH;

  const rankedAtActive = useMemo(() => {
    return [...series].sort(
      (a, b) => (b.points[activeIdx]?.amount ?? 0) - (a.points[activeIdx]?.amount ?? 0),
    );
  }, [series, activeIdx]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">
          Inspecting <span className="font-medium text-foreground">{activePeriod?.label}</span>
          {focusedSlug
            ? " · click the active company again to show all"
            : " · click a company to isolate its trend"}
        </p>
        {focusedSlug ? (
          <Link
            href={`/companies/${focusedSlug}`}
            className="text-xs font-medium text-primary underline-offset-2 hover:underline"
          >
            Open company profile →
          </Link>
        ) : null}
      </div>

      <div ref={chartRef} className="w-full overflow-x-auto">
        <p className="mb-2 text-[11px] text-muted-foreground sm:hidden">
          Swipe the chart sideways to read every quarter.
        </p>
        <svg
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          className="h-auto w-full min-w-[640px] select-none"
          role="img"
          aria-label="Quarterly AI lobbying spend for major companies"
          onMouseLeave={() => setHoveredPeriodIdx(null)}
        >
          {ticks.map((tick, idx) => {
            const y = yFor(tick);
            return (
              <g key={idx}>
                <line
                  x1={PAD_L}
                  x2={VIEW_W - PAD_R}
                  y1={y}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity={0.1}
                />
                <text
                  x={PAD_L - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-muted-foreground text-[13px]"
                >
                  {formatCompactMoney(tick)}
                </text>
              </g>
            );
          })}

          <line
            x1={xFor(activeIdx)}
            x2={xFor(activeIdx)}
            y1={PAD_T}
            y2={VIEW_H - PAD_B}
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
                  strokeWidth={isFocused ? 3.2 : 2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {company.points.map((point, idx) => (
                  <circle
                    key={point.periodId}
                    cx={xFor(idx)}
                    cy={yFor(point.amount)}
                    r={idx === activeIdx ? (isFocused ? 5 : 4) : 2.5}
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
                  y={VIEW_H - 10}
                  textAnchor={idx === 0 ? "start" : idx === periods.length - 1 ? "end" : "middle"}
                  className={
                    idx === activeIdx
                      ? "fill-foreground text-[13px] font-semibold"
                      : "fill-muted-foreground text-[13px]"
                  }
                >
                  {period.label.replace("20", "")}
                </text>
                <rect
                  x={Math.max(PAD_L - 10, x - colW / 2)}
                  y={PAD_T}
                  width={colW}
                  height={innerH + PAD_B}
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

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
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
                  ? "flex cursor-pointer flex-col gap-2 rounded-lg border border-foreground/30 bg-muted/70 px-3 py-2.5 text-left"
                  : "flex cursor-pointer flex-col gap-2 rounded-lg border border-border/70 bg-card px-3 py-2.5 text-left hover:bg-muted/40"
              }
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex min-w-0 items-center gap-2">
                  <CompanyLogo slug={company.slug} name={company.name} />
                  <span className="truncate text-sm font-medium text-foreground">{company.name}</span>
                </span>
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: company.color }}
                />
              </div>
              <div className="flex items-end justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold tabular-nums text-foreground">
                    {point && point.amount > 0 ? formatCompactMoney(point.amount) : "No AI filing"}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {qoqPct != null
                      ? `${formatSignedPct(qoqPct)} vs prior quarter`
                      : point && point.amount > 0
                        ? "First AI quarter"
                        : first && activeIdx < firstIdx
                          ? "No AI filing yet"
                          : "No matched AI spend"}
                  </p>
                </div>
                <div className="flex h-7 w-16 items-end gap-0.5">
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
                      ? "text-[11px] font-medium text-emerald-700"
                      : "text-[11px] font-medium text-rose-700"
                  }
                >
                  {formatSignedPct(sinceStartPct)} since first AI quarter
                </p>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

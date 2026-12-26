"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CompanyLogo } from "@/components/company-logo";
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
  const [activeSlug, setActiveSlug] = useState<string | null>(null);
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
                    onClick={() => setHoveredPeriodIdx(idx)}
                  />
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      <ul className="flex flex-wrap gap-x-3 gap-y-2">
        {rankedAtActive.map((company) => {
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
                    ? "inline-flex items-center gap-1.5 border-b-2 border-foreground py-1 text-sm font-medium text-foreground"
                    : "inline-flex items-center gap-1.5 border-b-2 border-transparent py-1 text-sm text-muted-foreground hover:text-foreground"
                }
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: company.color }} />
                <CompanyLogo slug={company.slug} name={company.name} />
                {company.name}
              </button>
            </li>
          );
        })}
      </ul>

      {(() => {
        const inspectSlug = focusedSlug ?? activeSlug;
        const company = series.find((item) => item.slug === inspectSlug) ?? rankedAtActive[0];
        if (!company) return null;
        const point = company.points[activeIdx];
        const prior = activeIdx > 0 ? company.points[activeIdx - 1] : undefined;
        const qoqPct =
          prior?.reported && point?.reported && prior.amount > 0
            ? ((point.amount - prior.amount) / prior.amount) * 100
            : null;
        const amountLabel = !point?.reported
          ? "No AI filing this quarter"
            : point.amount === 0
            ? "Reported $0"
            : formatMoney(point.amount);
        return (
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{company.name}</span>
            {" · "}
            {amountLabel}
            {qoqPct != null ? (
              <>
                {" · "}
                <Delta pct={qoqPct} /> vs prior quarter
              </>
            ) : prior && point?.reported && prior.reported && prior.amount <= 0 ? (
              " · prior quarter is not a usable baseline"
            ) : null}
            {focusedSlug ? " · tap again to show every company" : " · tap a company to isolate its trend"}
          </p>
        );
      })()}
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  CATEGORY_COLORS,
  formatCompactMoney,
  formatSignedPct,
  type CategoryId,
  type Period,
  type ScopeId,
} from "@/lib/format";

export type CategorySeriesRow = {
  id: CategoryId;
  name: string;
  shortName: string;
  points: {
    periodId: string;
    label: string;
    amount: number;
    clientCount: number;
    filingCount: number;
  }[];
};

type MetricMode = "index" | "amount" | "clients";

const VIEW_W = 640;
const VIEW_H = 260;
const PAD_L = 56;
const PAD_R = 18;
const PAD_T = 18;
const PAD_B = 36;

export function CategoryTrendsChart({
  periods,
  series,
  selectedPeriodId,
  scope,
}: {
  periods: Period[];
  series: CategorySeriesRow[];
  selectedPeriodId: string;
  scope: ScopeId;
}) {
  const [mode, setMode] = useState<MetricMode>("index");
  const [focusedCategory, setFocusedCategory] = useState<CategoryId | null>(null);
  const [hoveredPeriodIdx, setHoveredPeriodIdx] = useState<number | null>(null);

  const activeIdx =
    hoveredPeriodIdx ??
    Math.max(
      0,
      periods.findIndex((p) => p.id === selectedPeriodId),
    );
  const activePeriod = periods[activeIdx] ?? periods[periods.length - 1];

  const { plotted, yMin, yMax, ticks } = useMemo(() => {
    const computed = series.map((cat) => {
      const base = cat.points[0]?.amount ?? 0;
      const values = cat.points.map((pt) => {
        if (mode === "amount") return pt.amount;
        if (mode === "clients") return pt.clientCount;
        return base > 0 ? (pt.amount / base) * 100 : 100;
      });
      return { ...cat, values };
    });

    const allVals = computed.flatMap((c) => c.values);
    const rawMax = Math.max(...allVals, mode === "index" ? 110 : 1);
    const rawMin = mode === "index" ? Math.min(...allVals, 90) : 0;

    const minVal = mode === "index" ? Math.floor(rawMin / 10) * 10 : 0;
    const maxVal =
      mode === "index"
        ? Math.ceil(rawMax / 20) * 20
        : rawMax * 1.12;

    const tickCount = 4;
    const step = (maxVal - minVal) / tickCount;
    const tickValues = Array.from({ length: tickCount + 1 }, (_, i) => minVal + step * i);

    return { plotted: computed, yMin: minVal, yMax: maxVal, ticks: tickValues };
  }, [series, mode]);

  const innerW = VIEW_W - PAD_L - PAD_R;
  const innerH = VIEW_H - PAD_T - PAD_B;
  const xFor = (idx: number) =>
    periods.length <= 1 ? PAD_L + innerW / 2 : PAD_L + (idx / (periods.length - 1)) * innerW;
  const yFor = (val: number) =>
    PAD_T + innerH - ((val - yMin) / Math.max(yMax - yMin, 1)) * innerH;

  const formatTick = (val: number) => {
    if (mode === "amount") return formatCompactMoney(val);
    if (mode === "clients") return `${Math.round(val)}`;
    return `${Math.round(val)}`;
  };

  const rankedAtActive = useMemo(() => {
    return [...plotted].sort((a, b) => (b.values[activeIdx] ?? 0) - (a.values[activeIdx] ?? 0));
  }, [plotted, activeIdx]);

  const scopeParam = scope !== "tech-company" ? `&scope=${scope}` : "";

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex flex-wrap gap-1 rounded-xl border border-border/80 bg-muted/60 p-1">
          {[
            { id: "index" as const, label: "Growth index (25 Q1 = 100)" },
            { id: "amount" as const, label: "Quarterly spend ($)" },
            { id: "clients" as const, label: "Active organizations" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id)}
              className={
                mode === tab.id
                  ? "rounded-lg bg-card px-3 py-1.5 text-xs font-medium text-foreground shadow-xs"
                  : "rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
              }
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>
            Inspecting <span className="font-medium text-foreground">{activePeriod?.label}</span>
            {focusedCategory
              ? " · click active category again to show all"
              : " · click any category below to isolate"}
          </span>
          {focusedCategory ? (
            <Link
              href={`/categories/${focusedCategory}?period=${activePeriod?.id ?? selectedPeriodId}${scopeParam}`}
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              Open category →
            </Link>
          ) : null}
        </div>
      </div>

      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          className="h-auto w-full select-none"
          role="img"
          aria-label="Quarterly lobbying trends across seven technology categories"
          onMouseLeave={() => setHoveredPeriodIdx(null)}
        >
          {/* Horizontal gridlines */}
          {ticks.map((tick, idx) => {
            const y = yFor(tick);
            const isBaseline = mode === "index" && Math.abs(tick - 100) < 0.5;
            return (
              <g key={idx}>
                <line
                  x1={PAD_L}
                  x2={VIEW_W - PAD_R}
                  y1={y}
                  y2={y}
                  stroke={isBaseline ? "currentColor" : "currentColor"}
                  strokeOpacity={isBaseline ? 0.3 : 0.1}
                  strokeDasharray={isBaseline ? "4 4" : undefined}
                />
                <text
                  x={PAD_L - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-muted-foreground text-[13px]"
                >
                  {formatTick(tick)}
                </text>
              </g>
            );
          })}

          {/* Baseline 100 line if not already on a tick */}
          {mode === "index" && yMin < 100 && yMax > 100 ? (
            <line
              x1={PAD_L}
              x2={VIEW_W - PAD_R}
              y1={yFor(100)}
              y2={yFor(100)}
              stroke="currentColor"
              strokeOpacity={0.28}
              strokeDasharray="4 4"
            />
          ) : null}

          {/* Active quarter guide */}
          <line
            x1={xFor(activeIdx)}
            x2={xFor(activeIdx)}
            y1={PAD_T}
            y2={VIEW_H - PAD_B}
            stroke="currentColor"
            strokeOpacity={0.18}
          />

          {/* Category lines */}
          {plotted.map((cat) => {
            const color = CATEGORY_COLORS[cat.id];
            const isDimmed = focusedCategory !== null && focusedCategory !== cat.id;
            const isFocused = focusedCategory === cat.id;
            const pathD = cat.values
              .map((val, idx) => `${idx === 0 ? "M" : "L"} ${xFor(idx).toFixed(1)} ${yFor(val).toFixed(1)}`)
              .join(" ");
            return (
              <g key={cat.id} style={{ opacity: isDimmed ? 0.16 : 1 }} className="transition-opacity">
                <path
                  d={pathD}
                  fill="none"
                  stroke={color}
                  strokeWidth={isFocused ? 3.2 : 2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {cat.values.map((val, idx) => (
                  <circle
                    key={idx}
                    cx={xFor(idx)}
                    cy={yFor(val)}
                    r={idx === activeIdx ? (isFocused ? 5 : 4) : 2.5}
                    fill={color}
                    stroke="#fffdf8"
                    strokeWidth={idx === activeIdx ? 1.5 : 0.8}
                  />
                ))}
              </g>
            );
          })}

          {/* Quarter x-axis labels & invisible hit columns */}
          {periods.map((period, idx) => {
            const x = xFor(idx);
            const colW = periods.length > 1 ? innerW / (periods.length - 1) : innerW;
            return (
              <g key={period.id}>
                <text
                  x={x}
                  y={VIEW_H - 10}
                  textAnchor="middle"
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

      {/* Interactive ranked legend for the active quarter */}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {rankedAtActive.map((cat) => {
          const color = CATEGORY_COLORS[cat.id];
          const pt = cat.points[activeIdx];
          const firstAmt = cat.points[0]?.amount ?? 0;
          const growthPct =
            firstAmt > 0 && pt && activeIdx > 0
              ? ((pt.amount - firstAmt) / firstAmt) * 100
              : null;
          const isSelected = focusedCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setFocusedCategory(isSelected ? null : cat.id)}
              aria-pressed={isSelected}
              className={
                isSelected
                  ? "flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-foreground/30 bg-muted/70 px-3 py-2 text-left"
                  : "flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border/70 bg-card px-3 py-2 text-left hover:bg-muted/40"
              }
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: color }}
                  />
                  <span className="truncate text-xs font-medium text-foreground">
                    {cat.name}
                  </span>
                </div>
                <p className="mt-0.5 pl-4 text-[11px] text-muted-foreground">
                  {pt ? `${formatCompactMoney(pt.amount)} · ${pt.clientCount} orgs` : "—"}
                </p>
              </div>
              <div className="shrink-0 text-right">
                {mode === "index" ? (
                  <span className="text-xs font-semibold tabular-nums text-foreground">
                    {Math.round(cat.values[activeIdx] ?? 100)}
                  </span>
                ) : mode === "clients" ? (
                  <span className="text-xs font-semibold tabular-nums text-foreground">
                    {pt?.clientCount ?? 0}
                  </span>
                ) : (
                  <span className="text-xs font-semibold tabular-nums text-foreground">
                    {pt ? formatCompactMoney(pt.amount) : "$0"}
                  </span>
                )}
                {growthPct != null ? (
                  <p
                    className={
                      growthPct >= 0
                        ? "text-[11px] font-medium text-emerald-700"
                        : "text-[11px] font-medium text-rose-700"
                    }
                  >
                    {formatSignedPct(growthPct)} vs 25 Q1
                  </p>
                ) : null}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

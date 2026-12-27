"use client";

import { Fragment, useId, useState } from "react";
import Link from "next/link";
import { CompanyLogo } from "@/components/company-logo";
import { ExactValue } from "@/components/exact-value";
import type { DirectoryParams } from "@/lib/directory";
import { formatMoney, formatRankedMoney, formatSignedPct } from "@/lib/format";
import type { HomeSpender, HomeSpending } from "@/lib/home-spending";
import { withQuery } from "@/lib/query";

const views = [
  ["leaders", "Top spenders"],
  ["increases", "Biggest increases"],
  ["decreases", "Biggest drops"],
] as const;

type View = typeof views[number][0];

function Trend({ row }: { row: HomeSpender }) {
  const id = useId();
  const { history, breaks } = row;
  const known = history.filter(n => n !== null);
  if (!known.length) return <span className="text-muted-foreground">—</span>;
  const high = Math.max(...known);
  const span = Math.max(high - Math.min(...known), high * 0.3, 1);
  const middle = (high + Math.min(...known)) / 2;
  // Leave a gap for missing quarters and changes in reporting basis.
  const runs: string[][] = [];
  history.forEach((n, i) => {
    if (n === null) return;
    if (history[i - 1] == null || breaks.includes(i)) runs.push([]);
    const x = history.length === 1 ? 50 : 4 + 92 * i / (history.length - 1);
    runs.at(-1)!.push(x.toFixed(1) + "," + (16 + 22 * (middle - n) / span).toFixed(1));
  });
  return (
    <svg viewBox="0 0 100 32" aria-hidden="true" className="mx-auto w-full max-w-28">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".17" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".01" />
        </linearGradient>
      </defs>
      {runs.map(run => {
        const [x, y] = run.at(-1)!.split(",");
        return (
          <g key={run[0]}>
            <polygon points={run.join(" ") + " " + x + ",32 " + run[0].split(",")[0] + ",32"} fill={"url(#" + id + ")"} />
            <polyline points={run.join(" ")} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            <circle cx={x} cy={y} r="2.8" fill="currentColor" />
          </g>
        );
      })}
    </svg>
  );
}

function signedDollars(delta: number) {
  return (delta > 0 ? "+" : delta < 0 ? "−" : "") + formatRankedMoney(Math.abs(delta));
}

export function HomeLeaderboard({ data, context }: { data: HomeSpending; context: DirectoryParams }) {
  const [view, setView] = useState<View>("leaders");
  const [open, setOpen] = useState<string | null>(null);
  const { periods, featured, prior } = data;
  const last = periods.at(-1)!;
  const comparison = prior && "Q" + last.id.slice(-1) + " vs Q" + prior.slice(-1);
  const mover = view !== "leaders";

  function renderRow(row: HomeSpender) {
    const { slug, name, amount, pct, delta } = row;
    const expanded = open === slug;
    const panelId = "spend-" + slug;
    const changeColor = pct == null || !Math.round(pct) ? "text-muted-foreground"
      : pct > 0 ? "text-[#067352]" : "text-[#b33c2d]";
    return (
      <Fragment key={slug}>
        <tr className="h-[50px] border-b hover:bg-secondary/60">
          <td className="text-left text-xs text-muted-foreground max-[450px]:text-[11px]">{row.rank ?? "—"}</td>
          <th scope="row" className="text-left font-semibold">
            <div className="flex items-center gap-2 py-2 pr-1 max-[420px]:gap-1">
              <CompanyLogo slug={slug} name={name} className="max-[420px]:size-6 max-[360px]:hidden" />
              <div className="min-w-0 wrap-anywhere">
                <Link className="block underline-offset-3 hover:text-primary hover:underline" href={withQuery("/companies/" + slug, context)}>
                  {name}
                </Link>
                <Link className="block text-[11px] leading-4 font-normal text-muted-foreground underline-offset-2 hover:text-primary hover:underline sm:text-xs"
                  aria-label={name + " · " + row.measures + (row.measures === 1 ? " measure" : " measures") + " named in selected filings"}
                  title="Distinct tracked bills and resolutions named in the selected filings"
                  href={withQuery("/companies/" + slug, { ...context, tab: "bills" })}>
                  {row.measures} {row.measures === 1 ? "measure" : "measures"}<span className="max-[500px]:hidden min-[960px]:max-[1100px]:hidden"> named</span>
                </Link>
              </div>
            </div>
          </th>
          {prior && <td>
            <button type="button" aria-label={name + " quarterly spending"} aria-expanded={expanded} aria-controls={panelId}
              onClick={() => setOpen(expanded ? null : slug)}
              className="flex min-h-10 w-full items-center justify-center rounded text-primary hover:bg-blue-50 aria-expanded:bg-blue-50">
              <Trend row={row} />
            </button>
          </td>}
          <td className="font-bold max-[360px]:text-xs [&_.exact-caption]:right-0 [&_.exact-caption]:left-auto">
            {mover && delta !== null ? signedDollars(delta) :
              amount === null ? "—" : <ExactValue detail={formatMoney(amount)}>{formatRankedMoney(amount)}</ExactValue>}
          </td>
          {prior && <td className={"font-semibold " + changeColor}>
            {formatSignedPct(pct) ?? <span aria-label="No comparable change">—</span>}
          </td>}
        </tr>
        {prior && <tr id={panelId} hidden={!expanded}>
          <td colSpan={5} className="border-b bg-slate-50 p-3 text-left text-xs leading-5">
            <p className="font-semibold">{name} · Quarterly lobbying totals</p>
            <dl className="mt-2 grid grid-cols-2 gap-2 min-[450px]:grid-cols-4">
              {periods.map(({ id, label }, i) => (
                <div key={id}>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="font-medium">{row.history[i] === null ? "Unavailable" : formatMoney(row.history[i])}</dd>
                </div>
              ))}
            </dl>
            {row.breaks.length > 0 && <p className="mt-2">The reporting basis changed. Separate lines show different methods.</p>}
            <p className="mt-2 text-muted-foreground">{comparison} · {delta === null ? "No comparable totals" : signedDollars(delta)}</p>
          </td>
        </tr>}
      </Fragment>
    );
  }

  return (
    <div>
      {prior && (
        <div className="flex items-center gap-4 border-b text-[13px] font-semibold text-muted-foreground max-[400px]:gap-3 max-[400px]:text-xs sm:gap-6 sm:text-sm" role="group" aria-label="Rank spending">
          {views.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={view === key}
              onClick={() => { setView(key); setOpen(null); }}
              className="-mb-px min-h-11 border-b-2 border-transparent hover:text-primary aria-pressed:border-primary aria-pressed:text-primary">
              {label}
            </button>
          ))}
        </div>
      )}
      <table className="w-full table-fixed text-right text-[13px] leading-snug sm:text-[15px]">
        <caption className="sr-only">Spending ranks for the selected period.</caption>
        <thead className="text-[11px] text-muted-foreground min-[460px]:text-xs">
          <tr className="h-[34px] border-b [&>th]:font-medium">
            <th scope="col" className="w-6 text-left min-[450px]:w-[7%]" title="Spending rank in the selected period">#</th>
            <th scope="col" className="text-left">{context.scope === "all" ? "Organization" : "Company"}</th>
            {prior && <th scope="col" className="w-[16%] text-center min-[460px]:w-[21%]">Trend</th>}
            <th scope="col" className={prior ? "w-[21%]" : "w-[28%]"}>{mover ? "Change" : "All issues"}</th>
            {prior && <th scope="col" className="w-[18%] min-[460px]:w-[17%]">{comparison}</th>}
          </tr>
        </thead>
        <tbody>
          {data[view].map(renderRow)}
          {!data[view].length && <tr><td colSpan={5} className="border-b py-5 text-left text-sm text-muted-foreground">No comparable {view} for this quarter.</td></tr>}
        </tbody>
        {!mover && featured.length > 0 && (
          <tbody>
            <tr><th colSpan={prior ? 5 : 3} scope="rowgroup" className="border-b bg-secondary px-2 py-1.5 text-left text-xs font-semibold text-muted-foreground">Also tracking</th></tr>
            {featured.map(renderRow)}
          </tbody>
        )}
      </table>
      <p className="mt-2.5 text-xs leading-5 text-muted-foreground">
        {mover ? "Sorted by dollar change from the prior quarter. Ranks reflect total spending in the selected period. " : ""}
        {prior ? <>Changes compare {last.label} with {periods.at(-2)!.label}. Select a trend for quarterly totals.</>
          : "This is the first quarter tracked. No earlier totals are available."}
      </p>
    </div>
  );
}

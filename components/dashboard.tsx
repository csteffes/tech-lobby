"use client";

import Link from "next/link";
import { ExactValue } from "@/components/exact-value";
import { useId, useState, type ReactNode } from "react";
import { ChartNoAxesColumn, TableProperties, ChevronDown, SlidersHorizontal } from "lucide-react";
import "./dashboard.css";

type Metric = { label: string; value: string | number; detail?: string };

export function DirectoryTools({ search, count, label, children }: {
  search: ReactNode; count: number; label: string; children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="directory-tools">
      {search}
      <button type="button" className="directory-switch" aria-expanded={open}
        aria-controls={id} onClick={() => setOpen(!open)}>
        <SlidersHorizontal size={15} aria-hidden /> Filters{count ? ' (' + count + ')' : ''}
      </button>
      <div id={id} role="group" aria-label={label} className="directory-options min-w-0" data-open={open}>
        {children}
      </div>
    </div>
  );
}

export function Dashboard({ context, metrics, children, chartLabel = "Explore charts" }: {
  chartLabel?: string;
  context: ReactNode;
  metrics: Metric[];
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <section className="dash" aria-label="Dashboard">
      <div className="dash-context" aria-live="polite">{context}</div>
      <dl className="dash-metrics">
        {metrics.map(({ label, value, detail }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{detail ? <ExactValue detail={detail}>{value}</ExactValue> : value}</dd>
          </div>
        ))}
      </dl>
      <button type="button" className="dash-expand" aria-expanded={open} aria-controls={id}
        onClick={() => setOpen(!open)}>{chartLabel}<ChevronDown size={17} aria-hidden /></button>
      <div id={id} className="dash-plots">{children}</div>
    </section>
  );
}

type Figure = { key?: string; name: string; detail: string };

export function Chart({ title, unit, figures, children, empty = "No matching records." }: {
  title: string;
  unit: string;
  figures: Figure[];
  children: ReactNode;
  empty?: string;
}) {
  const [table, setTable] = useState(false);
  const Icon = table ? ChartNoAxesColumn : TableProperties;
  return (
    <section aria-label={title} className="dash-chart">
      <div className="dash-heading">
        <h2>{title}</h2>
        <span>{unit}</span>
        {figures.length > 0 && (
          <button type="button" aria-label={`Exact values for ${title}`} aria-pressed={table}
            title={table ? "Show chart" : "Show exact values"} onClick={() => setTable(!table)}>
            <Icon size={16} aria-hidden />
          </button>
        )}
      </div>
      {!figures.length ? <p className="dash-empty">{empty}</p> : table ? (
        <dl className="dash-figures">
          {figures.map(({ key, name, detail }) => <div key={key ?? name}><dt>{name}</dt><dd>{detail}</dd></div>)}
        </dl>
      ) : children}
    </section>
  );
}

type Rank = Figure & {
  key: string;
  mark?: ReactNode;
  subtitle?: string;
  supportShare?: number;
  value: number;
  display?: string;
  href?: string;
  onClick?: () => void;
  selected?: boolean;
};

export function Ranking({ title, unit, rows, empty, max }: {
  title: string;
  unit: string;
  rows: Rank[];
  empty?: string;
  max?: number;
}) {
  const peak = max ?? Math.max(1, ...rows.map((row) => row.value));
  return (
    <Chart title={title} unit={unit} figures={rows} empty={empty}>
      <ol className="dash-ranks">
        {rows.map((row) => {
          const content = <>
            <span className="dash-name">{row.mark}<span>{row.name}
              {row.subtitle && <small>{row.subtitle}</small>}
            </span></span>
            <span className="dash-track" aria-hidden>
              <span style={{
                width: `${row.value / peak * 100}%`,
                background: row.supportShare === undefined ? undefined :
                  `linear-gradient(to right, var(--support) ${row.supportShare}%, var(--oppose) ${row.supportShare}%)`,
              }} />
            </span>
            <strong>{row.display ?? row.value.toLocaleString("en-US")}</strong>
            <span className="sr-only"> · {row.detail}</span>
          </>;
          const props = {
            className: "dash-rank",
            "data-tip": row.detail,
          };
          return <li key={row.key}>
            {row.href ? <Link {...props} href={row.href}>{content}</Link> :
              <button type="button" {...props} aria-pressed={row.selected} onClick={row.onClick}>{content}</button>}
          </li>;
        })}
      </ol>
    </Chart>
  );
}

// Bioguide IDs match the public-domain congressional portraits from unitedstates/images.
export function Portrait({ id, name }: { id?: string; name: string }) {
  const [failed, setFailed] = useState(false);
  const parts = name.split(" ");
  return (
    <span className="dash-portrait" aria-hidden>
      {!id || failed ? parts[0][0] + parts[parts.length - 1][0] :
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`https://unitedstates.github.io/images/congress/225x275/${id}.jpg`}
          alt="" width={28} height={28} referrerPolicy="no-referrer" onError={() => setFailed(true)} />}
    </span>
  );
}

"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { CompanyLogo } from "@/components/company-logo";
import { tileName } from "@/components/trend-heatmap";
import { formatMoney, formatRankedMoney } from "@/lib/format";
import type { HomeQuarter } from "@/lib/home-brief";
import { withQuery } from "@/lib/query";
import { signedChange, trendTone } from "@/lib/trend-map";

type Heatmap = HomeQuarter["heatmap"];

function trendsHref(period: string, window: "qoq" | "trailing4", company?: string) {
  return withQuery("/trends", { period, window, chamber: "congress", scope: "tech-company", company });
}

function SpenderMap({ heatmap }: { heatmap: Heatmap }) {
  const { tiles, period, label, prior } = heatmap;
  const [selected, setSelected] = useState(heatmap.selected);
  const active = tiles.find(tile => tile.slug === selected) ?? tiles[0];
  if (!active) return <p>No reported amounts for {label}.</p>;

  // Split by rank, then weight both the row height and each tile's width by spending.
  const bands = [tiles.slice(0, 2), tiles.slice(2, 5), tiles.slice(5)].filter(row => row.length);
  return (
    <>
      <p className="mb-3 text-[13px] text-muted-foreground">
        Federal lobbying, all issues{prior && " · Change vs " + prior.slice(0, 2)}
      </p>
      <div className="home-heatmap" role="group" aria-label={"Top tech spenders in " + label} aria-describedby="heatmap-key">
        <span id="heatmap-key" className="sr-only">
          Tile size shows total federal lobbying across all issues for companies with AI filings listing Congress.
          Blue shows increases and orange shows decreases. Select a company for details.
        </span>
        {bands.map(row => (
          <div key={row[0].slug} className="home-band" style={{ flexGrow: row.reduce((sum, tile) => sum + tile.amount, 0) }}>
            {row.map(tile => {
              const change = tile.pct === null ? "—" : signedChange(tile.pct, true);
              const comparison = tile.pct === null ? "No comparable quarter" : change + " vs " + prior;
              const description = [tile.name, formatMoney(tile.amount), comparison].join(" · ");
              return (
                <button key={tile.slug} type="button" className="home-tile" style={{ flexGrow: tile.amount }}
                  data-tone={trendTone(tile.pct, "spending")} aria-pressed={active.slug === tile.slug}
                  aria-label={description} title={description} aria-controls="spender-finding"
                  onClick={() => setSelected(tile.slug)}>
                  <span className="home-tile-content">
                    <span className="home-tile-name">
                      <CompanyLogo slug={tile.slug} name={tile.name} className="home-tile-logo" />
                      <span>{tileName(tile)}</span>
                    </span>
                    <span className="home-tile-value">
                      <strong>{formatRankedMoney(tile.amount)}</strong>
                      <span>{change}</span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <p id="spender-finding" aria-live="polite" aria-atomic="true"
        className="min-h-[54px] pt-3 text-[13px] leading-5 text-pretty text-muted-foreground">
        <strong className="text-foreground">{tileName(active)}</strong> {active.insight}{" "}
        <Link className="home-link ml-1 whitespace-nowrap" aria-label={"Details for " + active.name + " in Trends"}
          href={trendsHref(period, "qoq", active.slug)}>Details →</Link>
      </p>
    </>
  );
}

type OverviewProps = {
  headline: string;
  heatmap: Heatmap;
  quarterLead: ReactNode;
  annualLead: ReactNode;
  annualRanking: ReactNode;
  bills: ReactNode;
};

export function HomeOverview({ headline, heatmap, quarterLead, annualLead, annualRanking, bills }: OverviewProps) {
  const [annual, setAnnual] = useState(false);
  const { period, label } = heatmap;
  const filters = { period, window: annual ? "trailing4" : "quarter", chamber: "congress", scope: "tech-company" };
  return (
    <>
      <header className="border-b-[1.5px] border-foreground pb-4 sm:pb-6">
        <h1 className="font-heading text-[29px] leading-[1.08] font-extrabold sm:text-[clamp(34px,4.2vw,47px)]">{headline}</h1>
        <div hidden={annual}>{quarterLead}</div>
        <div hidden={!annual}>{annualLead}</div>
      </header>
      <div className="grid min-[760px]:grid-cols-2 min-[760px]:py-6">
        <section id="spending" aria-labelledby="leaders" className="flex min-w-0 flex-col py-5 min-[760px]:border-r min-[760px]:py-0 min-[760px]:pr-[6%]">
          <div className="home-panel-heading">
            <h2 id="leaders" className="font-heading">Top tech spenders</h2>
            {annualRanking && (
              <div className="home-switch" role="group" aria-label="Spending period">
                <button type="button" aria-pressed={!annual} aria-controls="quarter-spending" onClick={() => setAnnual(false)}>{label}</button>
                <button type="button" aria-pressed={annual} aria-controls="annual-spending" onClick={() => setAnnual(true)}>4 quarters</button>
              </div>
            )}
          </div>
          <div id="quarter-spending" className="home-spending-view" hidden={annual}>
            <SpenderMap heatmap={heatmap} />
          </div>
          <div id="annual-spending" className="home-spending-view" hidden={!annual}>{annualRanking}</div>
          <div className="mt-1 flex flex-wrap items-center gap-x-5">
            <Link className="home-link inline-flex min-h-10 items-center" href={trendsHref(period, annual ? "trailing4" : "qoq")}>Full heatmap →</Link>
            <Link className="home-link inline-flex min-h-10 items-center" href={withQuery("/companies", filters)}>All companies →</Link>
          </div>
        </section>
        {bills}
      </div>
    </>
  );
}

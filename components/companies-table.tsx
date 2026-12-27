"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DirectoryTools } from "@/components/dashboard";
import { CompanyDashboard } from "@/components/company-dashboard";
import type { CompanyDashboardData } from "@/lib/company-dashboard";
import { CompanyIdentity } from "@/components/company-logo";
import { CompanyShortcuts } from "@/components/company-priority";
import { Delta } from "@/components/delta";
import { Input } from "@/components/ui/input";
import type { DirectoryFilters, DirectoryRow } from "@/lib/directory";
import { formatMoney, formatCompactMoney, formatRankedMoney, type Period } from "@/lib/format";
import { withQuery } from "@/lib/query";

const PAGE_SIZE = 50;
const selectStyle = "h-10 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring/50";

export function CompaniesTable({
  rows,
  dashboard,
  filters,
  periods,
  range,
}: {
  rows: DirectoryRow[];
  dashboard: CompanyDashboardData;
  filters: DirectoryFilters;
  periods: Period[];
  range: string[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const { period, window, chamber, scope, sort } = filters;
  const index = periods.findIndex((item) => item.id === period);
  const first = periods[0]?.label;
  const single = window === "quarter";
  const defaultWindow = periods.length >= 4 ? "trailing4" : "quarter";
  const growth = sort === "growth-7q" || sort === "yoy-pct";
  const showChange = single && index > 0 && sort !== "filings";
  const changeLabel = sort === "growth-7q" ? `vs ${first}` : sort === "yoy-pct" ? "vs " + periods[index - 4]?.label : "vs " + periods[index - 1]?.label;
  const rangeLabel = range.length > 1 ? `${range[0]} – ${range[range.length - 1]}` : range[0];
  const needle = query.trim().toLowerCase();
  const matching = needle ? rows.filter((row) =>
    row.name.toLowerCase().includes(needle) || row.aliases.some((name) => name.toLowerCase().includes(needle))
  ) : rows;
  const total = matching.reduce((sum, row) => sum + row.amount, 0);
  const profileContext = {
    period,
    scope,
    chamber,
    window: single ? undefined : window,
    sort: sort === "spend" ? undefined : sort,
  };

  function update(field: keyof DirectoryFilters, value: string) {
    const next = { ...filters, [field]: value };
    const end = periods.findIndex((item) => item.id === next.period);
    if (next.window === "trailing4" && end < 3) next.window = "quarter";
    if (next.sort !== "filings" && (
      next.window !== "quarter" || end < 1 || (next.sort === "yoy-pct" && end < 4)
    )) next.sort = "spend";
    setLimit(PAGE_SIZE);
    startTransition(() => router.replace(withQuery("/companies", {
      ...next,
      window: next.window === "quarter" ? undefined : next.window,
      sort: next.sort === "spend" ? undefined : next.sort,
    }), { scroll: false }));
  }

  return (
    <section aria-label="Company rankings" aria-busy={pending} className="min-w-0 space-y-3">
      <DirectoryTools label="Filter and sort organizations"
        count={[scope !== "tech-company", chamber !== "congress", window !== defaultWindow, sort !== "spend", index !== periods.length - 1].filter(Boolean).length}
        search={
        <Input
          type="search"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setLimit(PAGE_SIZE); }}
          placeholder="Find an organization"
          aria-label="Filter companies"
          className="min-w-0"
        />
        }>
        <select aria-label="Organizations" className={selectStyle} value={scope} onChange={(event) => update("scope", event.target.value)}>
          <option value="tech-company">Tech</option>
          <option value="tech-association">Trade groups</option>
          <option value="tech-all">Tech + trade groups</option>
          <option value="all">All organizations</option>
        </select>
        <select aria-label="Chamber" className={selectStyle} value={chamber} onChange={(event) => update("chamber", event.target.value)}>
          <option value="congress">Congress</option>
          <option value="house">House</option>
          <option value="senate">Senate</option>
          <option value="any">All contacts</option>
        </select>
        <select aria-label={single ? "Quarter" : "Ending quarter"} className={selectStyle} value={period} onChange={(event) => update("period", event.target.value)}>
          {[...periods].reverse().map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
        <select aria-label="Timeframe" className={selectStyle} value={window} onChange={(event) => update("window", event.target.value)}>
          <option value="quarter">One quarter</option>
          <option value="trailing4" disabled={index < 3}>Last 4 quarters</option>
          <option value="all">Since {first}</option>
        </select>
        <select aria-label="Sort by" className={`${selectStyle} col-span-2 sm:col-span-1`} value={sort} onChange={(event) => update("sort", event.target.value)}>
          <option value="spend">Highest total</option>
          <option value="filings">Most filings</option>
          <option value="qoq-delta" disabled={!single || index < 1}>Quarterly $ increase</option>
          <option value="yoy-pct" disabled={!single || index < 4}>Annual growth %</option>
          <option value="growth-7q" disabled={!single || index < 1}>Growth % since {first}</option>
        </select>
      </DirectoryTools>
      {!needle && <CompanyShortcuts filters={profileContext} available={rows} />}
      <CompanyDashboard data={dashboard} context={profileContext} range={rangeLabel}
        select={(id) => update("period", id)} />
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm text-muted-foreground">
        {(needle || growth || sort === "qoq-delta") && matching.length ? <p aria-live="polite">
          <strong className="text-foreground">{matching.some((row) => row.reported) ? formatCompactMoney(total) : "No reported total"}</strong> across{" "}
          {matching.length.toLocaleString()} {matching.length === 1 ? "organization" : "organizations"} · {rangeLabel}
        </p> : null}
        <p className="text-xs">Both chambers unless noted.</p>
      </div>
      {growth || sort === "qoq-delta" ? (
        <p className="text-xs text-muted-foreground">
          Rankings require comparable reports for both quarters{growth ? ` and at least $250K in ${rangeLabel}` : ""}.
        </p>
      ) : null}
      {matching.length ? (
        <table className="w-full table-fixed text-left text-sm">
          <thead className="border-y text-xs text-muted-foreground">
            <tr>
              <th className="w-9 py-2 font-medium sm:w-14">Rank</th>
              <th className="font-medium">Organization</th>
              <th className="hidden w-20 text-right font-medium sm:table-cell">Filings</th>
              <th className="w-28 text-right font-medium sm:w-32">All issues</th>
              {showChange ? <th className="hidden w-28 text-right font-medium sm:table-cell">{changeLabel}</th> : null}
            </tr>
          </thead>
          <tbody className="divide-y border-b">
            {matching.slice(0, limit).map((row) => {
              const change = sort === "qoq-delta" && row.delta != null
                ? `${row.delta > 0 ? "+" : ""}${formatRankedMoney(row.delta)}`
                : <Delta pct={row.pct} />;
              return (
                <tr key={row.slug} className="hover:bg-muted/40">
                  <td className="py-3 text-xs text-muted-foreground">{row.rank}</td>
                  <td className="py-2 pr-1">
                    <CompanyIdentity
                      name={row.name}
                      slug={row.slug}
                      href={withQuery(`/companies/${row.slug}`, profileContext)}
                      nameClassName="[overflow-wrap:anywhere]"
                      className="align-middle"
                    />
                    {row.exception ? <div className="pl-9 text-xs text-muted-foreground">{row.exception}</div> : null}
                  </td>
                  <td className="hidden text-right text-muted-foreground sm:table-cell">{row.filings}</td>
                  <td className="text-right" title={row.reported ? formatMoney(row.amount) : "Unreported"}>
                    {row.reported ? <span className="font-semibold">{formatRankedMoney(row.amount)}</span> : <span className="text-xs text-muted-foreground">Unreported</span>}
                    <div className="text-xs text-muted-foreground sm:hidden">
                      {showChange && row.reported ? <>{change} {changeLabel}</> : <>{row.filings} {row.filings === 1 ? "filing" : "filings"}</>}
                    </div>
                  </td>
                  {showChange ? <td className="hidden text-right sm:table-cell">{change}</td> : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p role="status" className="border-t py-6 text-sm text-muted-foreground">No organizations match these filters.</p>
      )}
      {matching.length > limit ? (
        <button type="button" className="min-h-10 text-sm font-medium text-primary hover:underline" onClick={() => setLimit(limit + PAGE_SIZE)}>
          Show {Math.min(matching.length - limit, PAGE_SIZE)} more ({matching.length - limit} remaining)
        </button>
      ) : null}
      {showChange && sort === "spend" ? (
        <p className="text-xs text-muted-foreground">A dash means the two quarters lack comparable reports.</p>
      ) : null}
    </section>
  );
}

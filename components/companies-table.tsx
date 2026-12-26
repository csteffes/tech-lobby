"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CompanyIdentity } from "@/components/company-logo";
import { Delta } from "@/components/delta";
import { EmptyNote } from "@/components/ui-bits";
import { ScrollRow } from "@/components/scroll-row";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  formatCompactMoney,
  formatMoney,
  formatSignedPct,
  orgTypeLabel,
  type OrgType,
  type Period,
} from "@/lib/format";

export type CompanyRowItem = {
  slug: string;
  name: string;
  orgType: OrgType;
  description: string;
  lobbiedHouse: boolean;
  lobbiedSenate: boolean;
  lobbiedCongress: boolean;
  latestAmount: number;
  trailing4Amount: number;
  allPeriodAmount: number;
  qoqDelta: number | null;
  qoqPct: number | null;
  yoyPct: number | null;
  periodGrowthPct: number | null;
  filingCount: number;
  outsideFirmCount: number;
  byPeriod: Record<
    string,
    {
      amount: number;
      filingCount: number;
      lobbiedHouse: boolean;
      lobbiedSenate: boolean;
      basis?: "income" | "expenses";
    }
  >;
};

type WindowId = "latest" | "trailing4" | "all" | string;
type ScopeFilter = "tech-company" | "tech-association" | "tech-all" | "all";
type ChamberFilter = "congress" | "house" | "senate" | "any";
type SortId = "spend" | "qoq-delta" | "yoy-pct" | "growth-7q" | "filings";

export function CompaniesTable({
  companies,
  periods,
  latestPeriodId,
  initialScope = "tech-company",
  initialSort = "spend",
  initialPeriod,
}: {
  companies: CompanyRowItem[];
  periods: Period[];
  latestPeriodId: string;
  initialScope?: ScopeFilter;
  initialSort?: SortId;
  initialPeriod?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [scope, setScope] = useState<ScopeFilter>(initialScope);
  const [windowId, setWindowId] = useState<WindowId>(initialPeriod ?? "latest");
  const [chamber, setChamber] = useState<ChamberFilter>("congress");
  const [sortBy, setSortBy] = useState<SortId>(initialSort);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(50);

  useEffect(() => {
    const params = new URLSearchParams(searchParams.toString());
    if (scope === "tech-company") params.delete("scope");
    else params.set("scope", scope);
    if (!windowId || windowId === "latest" || windowId === latestPeriodId) params.delete("period");
    else params.set("period", windowId);
    if (sortBy === "spend") params.delete("sort");
    else params.set("sort", sortBy);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [scope, windowId, sortBy, latestPeriodId, pathname, router, searchParams]);

  const latestLabel =
    periods.find((p) => p.id === latestPeriodId)?.label ?? latestPeriodId;

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();

    const matching = companies
      .filter((company) => {
        if (scope === "tech-company" && company.orgType !== "tech-company" && company.orgType !== "venture") return false;
        if (scope === "tech-association" && company.orgType !== "tech-association") return false;
        if (
          scope === "tech-all" &&
          company.orgType !== "tech-company" &&
          company.orgType !== "venture" &&
          company.orgType !== "tech-association"
        ) {
          return false;
        }

        const isSingleQuarter = windowId !== "trailing4" && windowId !== "all";
        const targetPeriodId = windowId === "latest" ? latestPeriodId : windowId;
        const periodEntry = isSingleQuarter ? company.byPeriod[targetPeriodId] : undefined;

        if (isSingleQuarter && !periodEntry) return false;

        const houseHit = isSingleQuarter
          ? Boolean(periodEntry?.lobbiedHouse)
          : company.lobbiedHouse;
        const senateHit = isSingleQuarter
          ? Boolean(periodEntry?.lobbiedSenate)
          : company.lobbiedSenate;
        if (chamber === "congress" && !houseHit && !senateHit) return false;
        if (chamber === "house" && !houseHit) return false;
        if (chamber === "senate" && !senateHit) return false;

        if (needle) {
          const hay = `${company.name} ${company.description}`.toLowerCase();
          if (!hay.includes(needle)) return false;
        }

        // For growth % sorts, require at least $250K in latest quarter so small bases don't flood the top
        if (sortBy === "yoy-pct" && (company.yoyPct == null || company.latestAmount < 250_000)) {
          return false;
        }
        if (
          sortBy === "growth-7q" &&
          (company.periodGrowthPct == null || company.latestAmount < 250_000)
        ) {
          return false;
        }

        return true;
      })
      .map((company) => {
        const isSingleQuarter = windowId !== "trailing4" && windowId !== "all";
        const targetPeriodId = windowId === "latest" ? latestPeriodId : windowId;
        const entry = isSingleQuarter ? company.byPeriod[targetPeriodId] : undefined;

        let displayAmount = entry?.amount ?? 0;
        let displayFilings = entry?.filingCount ?? 0;
        let displayHouse = entry?.lobbiedHouse ?? false;
        let displaySenate = entry?.lobbiedSenate ?? false;

        if (windowId === "trailing4") {
          displayAmount = company.trailing4Amount;
          displayFilings = company.filingCount;
          displayHouse = company.lobbiedHouse;
          displaySenate = company.lobbiedSenate;
        } else if (windowId === "all") {
          displayAmount = company.allPeriodAmount;
          displayFilings = company.filingCount;
          displayHouse = company.lobbiedHouse;
          displaySenate = company.lobbiedSenate;
        }

        return {
          company,
          displayAmount,
          displayFilings,
          displayHouse,
          displaySenate,
        };
      });

    matching.sort((a, b) => {
      if (sortBy === "qoq-delta") {
        return (b.company.qoqDelta ?? -Infinity) - (a.company.qoqDelta ?? -Infinity);
      }
      if (sortBy === "yoy-pct") {
        return (b.company.yoyPct ?? -Infinity) - (a.company.yoyPct ?? -Infinity);
      }
      if (sortBy === "growth-7q") {
        return (
          (b.company.periodGrowthPct ?? -Infinity) -
          (a.company.periodGrowthPct ?? -Infinity)
        );
      }
      if (sortBy === "filings") {
        return b.displayFilings - a.displayFilings || b.displayAmount - a.displayAmount;
      }
      return b.displayAmount - a.displayAmount || b.company.trailing4Amount - a.company.trailing4Amount;
    });

    return matching;
  }, [companies, scope, windowId, chamber, sortBy, query, latestPeriodId]);

  const totalDisplayedSpend = useMemo(
    () => rows.reduce((sum, item) => sum + item.displayAmount, 0),
    [rows],
  );

  const windowLabel =
    windowId === "latest"
      ? latestLabel
      : windowId === "trailing4"
        ? "Trailing 4 quarters"
        : windowId === "all"
          ? "All 7 quarters"
          : periods.find((p) => p.id === windowId)?.label ?? windowId;

  return (
    <div className="space-y-4">
      {/* Primary controls */}
      <div className="flex flex-col gap-4 border-y border-border py-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <ScrollRow wrap>
            {[
              { id: "tech-company" as const, label: "Tech companies & venture firms" },
              { id: "tech-association" as const, label: "Tech trade groups" },
              { id: "tech-all" as const, label: "Tech + trade groups" },
              { id: "all" as const, label: "All organizations" },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setScope(opt.id);
                  setLimit(50);
                }}
                className={
                  scope === opt.id
                    ? "border-b-2 border-primary py-2 text-sm font-medium whitespace-nowrap text-foreground"
                    : "border-b-2 border-transparent py-2 text-sm font-medium whitespace-nowrap text-muted-foreground hover:text-foreground"
                }
              >
                {opt.label}
              </button>
            ))}
          </ScrollRow>

          <ScrollRow wrap>
            {[
              { id: "congress" as const, label: "Lobbied Congress" },
              { id: "house" as const, label: "House" },
              { id: "senate" as const, label: "Senate" },
              { id: "any" as const, label: "Any branch" },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setChamber(opt.id)}
                className={
                  chamber === opt.id
                    ? "border-b-2 border-primary py-2 text-sm font-medium whitespace-nowrap text-foreground"
                    : "border-b-2 border-transparent py-2 text-sm font-medium whitespace-nowrap text-muted-foreground hover:text-foreground"
                }
              >
                {opt.label}
              </button>
            ))}
          </ScrollRow>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by organization name"
            aria-label="Filter companies"
            className="h-10"
          />

          <select
            value={windowId}
            onChange={(e) => setWindowId(e.target.value)}
            aria-label="Timeframe"
            className="h-9 rounded-md border border-input bg-background px-2.5 text-sm text-foreground outline-none hover:border-foreground/30 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
          >
            <option value="latest">Latest quarter ({latestLabel})</option>
            <option value="trailing4">Trailing 4 quarters</option>
            <option value="all">All 7 quarters (25 Q1 – 26 Q3)</option>
            <optgroup label="Individual quarter">
              {periods.map((period) => (
                <option key={period.id} value={period.id}>
                  {period.label}
                </option>
              ))}
            </optgroup>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortId)}
            aria-label="Sort by"
            className="h-9 rounded-md border border-input bg-background px-2.5 text-sm text-foreground outline-none hover:border-foreground/30 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
          >
            <option value="spend">Sort: Highest total</option>
            <option value="qoq-delta">Sort: Biggest QoQ $ jump</option>
            <option value="yoy-pct">Sort: Fastest YoY growth (%)</option>
            <option value="growth-7q">Sort: Fastest 7-quarter growth (%)</option>
            <option value="filings">Sort: Most filings</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>
            Showing <strong className="text-foreground">{Math.min(limit, rows.length)}</strong> of{" "}
            <strong className="text-foreground">{rows.length.toLocaleString()}</strong> organizations ·{" "}
            {windowLabel} combined total:{" "}
            <strong className="text-foreground">{formatCompactMoney(totalDisplayedSpend)}</strong>
          </span>
          {(sortBy === "yoy-pct" || sortBy === "growth-7q") ? (
            <span>Growth % ranks organizations spending at least $250K in {latestLabel}.</span>
          ) : null}
        </div>
      </div>

      {/* Leaderboard table */}
      {rows.length === 0 ? (
        <EmptyNote>No organizations match the current filters.</EmptyNote>
      ) : (
        <div className="rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">#</TableHead>
                <TableHead>Organization</TableHead>
                <TableHead className="text-right">{windowLabel}</TableHead>
                <TableHead className="hidden text-right sm:table-cell">7Q trend</TableHead>
                <TableHead className="hidden md:table-cell">Chambers</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.slice(0, limit).map((item, idx) => {
                const { company } = item;
                const sparkValues = periods.map((p) => company.byPeriod[p.id]?.amount ?? 0);
                const sparkMax = Math.max(...sparkValues, 1);
                const growthText = formatSignedPct(company.periodGrowthPct);
                const yoyText = formatSignedPct(company.yoyPct);
                const qoqDeltaText =
                  company.qoqDelta != null && company.qoqDelta !== 0
                    ? `${company.qoqDelta > 0 ? "+" : ""}${formatCompactMoney(company.qoqDelta)} QoQ`
                    : null;

                return (
                  <TableRow key={company.slug}>
                    <TableCell className="align-top text-xs tabular-nums text-muted-foreground">
                      {idx + 1}
                    </TableCell>
                    <TableCell className="max-w-[12.5rem] align-top whitespace-normal sm:max-w-none">
                      <div className="flex min-w-0 flex-col gap-1">
                        <CompanyIdentity
                          slug={company.slug}
                          name={company.name}
                          href={`/companies/${company.slug}`}
                          size="md"
                          className="min-w-0"
                          nameClassName="whitespace-normal"
                        />
                        {scope !== "tech-company" ? (
                          <Badge variant="outline" className="ml-[46px] w-fit text-[10px]">
                            {orgTypeLabel(company.orgType)}
                          </Badge>
                        ) : null}
                      </div>
                      {company.description ? (
                        <p className="mt-0.5 hidden line-clamp-1 pl-[46px] text-xs leading-4 text-muted-foreground sm:block">
                          {company.description}
                        </p>
                      ) : null}
                      <div className="mt-1.5 flex flex-wrap gap-1 lg:hidden">
                        {item.displayHouse ? <Badge variant="outline">House</Badge> : null}
                        {item.displaySenate ? <Badge variant="outline">Senate</Badge> : null}
                      </div>
                    </TableCell>
                    <TableCell className="align-top text-right whitespace-nowrap">
                      <div className="font-semibold tabular-nums">
                        {formatMoney(item.displayAmount)}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {sortBy === "qoq-delta" && qoqDeltaText
                          ? qoqDeltaText
                          : yoyText
                            ? <><Delta pct={company.yoyPct} /> YoY</>
                            : `${item.displayFilings} filings`}
                      </div>
                      {growthText ? (
                        <div className="text-xs sm:hidden">
                          <Delta pct={company.periodGrowthPct} /> vs 25 Q1
                        </div>
                      ) : null}
                      <div className="mt-2 ml-auto flex h-6 w-16 items-end gap-0.5 sm:hidden">
                        {sparkValues.map((val, sIdx) => (
                          <div
                            key={periods[sIdx]?.id ?? sIdx}
                            className={
                              periods[sIdx]?.id === latestPeriodId
                                ? "flex-1 rounded-t-[2px] bg-primary"
                                : "flex-1 rounded-t-[2px] bg-primary/35"
                            }
                            style={{
                              height: `${val > 0 ? Math.max(12, (val / sparkMax) * 100) : 4}%`,
                            }}
                          />
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="hidden align-top text-right sm:table-cell">
                      <div className="ml-auto flex h-7 w-24 items-end gap-0.5">
                        {sparkValues.map((val, sIdx) => (
                          <div
                            key={periods[sIdx]?.id ?? sIdx}
                            className={
                              periods[sIdx]?.id === latestPeriodId
                                ? "flex-1 rounded-t-[2px] bg-primary"
                                : "flex-1 rounded-t-[2px] bg-primary/35"
                            }
                            style={{
                              height: `${val > 0 ? Math.max(12, (val / sparkMax) * 100) : 4}%`,
                            }}
                            title={`${periods[sIdx]?.label}: ${formatCompactMoney(val)}`}
                          />
                        ))}
                      </div>
                      {growthText ? (
                        <p className="mt-1 text-[11px]">
                          <Delta pct={company.periodGrowthPct} /> vs 25 Q1
                        </p>
                      ) : (
                        <p className="mt-1 text-[11px] text-muted-foreground">No comparable 25 Q1</p>
                      )}
                    </TableCell>
                    <TableCell className="hidden align-top md:table-cell">
                      <div className="flex flex-wrap gap-1">
                        {item.displayHouse ? <Badge variant="outline">House</Badge> : null}
                        {item.displaySenate ? <Badge variant="outline">Senate</Badge> : null}
                        {!item.displayHouse && !item.displaySenate ? (
                          <span className="text-xs text-muted-foreground">Agencies only</span>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {rows.length > limit ? (
            <div className="border-t border-border/70 p-3 text-center">
              <button
                type="button"
                onClick={() => setLimit((prev) => prev + 50)}
                className="rounded-lg bg-muted px-4 py-1.5 text-xs font-medium text-foreground hover:bg-muted/80"
              >
                Show 50 more ({rows.length - limit} remaining)
              </button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

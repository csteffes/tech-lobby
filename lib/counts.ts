import type { ScopeId } from "@/lib/format";
import {
  companiesInScope,
  filingsForPeriod,
  snapshot,
  totalFor,
} from "@/lib/snapshot";

export type CountKind =
  | "overview-congress"
  | "overview-broader"
  | "trends-filing"
  | "directory-all-time"
  | "directory-quarter-congress";

export type LabeledCount = {
  kind: CountKind;
  count: number;
  periodId: string | null;
  scope: ScopeId;
  label: string;
  method: string;
};

function noun(scope: ScopeId, count: number): string {
  if (scope === "tech-company") {
    return count === 1 ? "tech company or venture firm" : "tech companies and venture firms";
  }
  return count === 1 ? "organization" : "organizations";
}

/** Overview: organizations whose AI filings reported House or Senate contact in the selected quarter. */
export function overviewCongressCount(periodId: string, scope: ScopeId): LabeledCount {
  const count = totalFor("ai", periodId, scope)?.congressClientCount ?? 0;
  return {
    kind: "overview-congress",
    count,
    periodId,
    scope,
    label: `${count.toLocaleString()} ${noun(scope, count)} contacting Congress`,
    method: "Counted when a filing that discusses AI reports contact with the House or Senate in this quarter.",
  };
}

/** Broader Overview total: every organization with an AI filing this quarter, including those without chamber contact. */
export function overviewBroaderCount(periodId: string, scope: ScopeId): LabeledCount {
  const count = totalFor("ai", periodId, scope)?.clientCount ?? 0;
  return {
    kind: "overview-broader",
    count,
    periodId,
    scope,
    label: `${count.toLocaleString()} ${noun(scope, count)} with an AI filing`,
    method: "Includes organizations whose AI filings did not report House or Senate contact.",
  };
}

/** Trends: organizations in scope with a positive quarterly total, whether or not they contacted Congress. */
export function trendsFilingCount(periodId: string, scope: ScopeId): LabeledCount {
  const count = companiesInScope(scope).filter((company) => (company.byPeriod[periodId]?.amount ?? 0) > 0).length;
  return {
    kind: "trends-filing",
    count,
    periodId,
    scope,
    label: `${count.toLocaleString()} ${noun(scope, count)} filing`,
    method: "Organizations with a positive all-issue total in this quarter. A reported zero is not counted. Chamber contact is not required.",
  };
}

/** Directory default universe: every consolidated organization in scope across the snapshot, not only the latest quarter. */
export function directoryAllTimeCount(scope: ScopeId): LabeledCount {
  const count = companiesInScope(scope).length;
  return {
    kind: "directory-all-time",
    count,
    periodId: null,
    scope,
    label: `${count.toLocaleString()} ${noun(scope, count)} in the directory`,
    method: "Every consolidated organization in this scope with at least one AI-matched filing in the snapshot, across all quarters.",
  };
}

/** Directory results for a selected quarter and Congress-contact filter. */
export function directoryQuarterCongressCount(periodId: string, scope: ScopeId): LabeledCount {
  const count = companiesInScope(scope).filter((company) => {
    const entry = company.byPeriod[periodId];
    return Boolean(entry && (entry.lobbiedHouse || entry.lobbiedSenate));
  }).length;
  return {
    kind: "directory-quarter-congress",
    count,
    periodId,
    scope,
    label: `${count.toLocaleString()} ${noun(scope, count)} contacting Congress`,
    method: "Same Congress-contact rule as the Overview: a filing that discusses AI and reports House or Senate contact in the selected quarter.",
  };
}

export function snapshotFilingCount(): number {
  return snapshot.filingCount;
}

export function filingsInView(periodId: string, scope: ScopeId): number {
  return filingsForPeriod(periodId, scope).length;
}

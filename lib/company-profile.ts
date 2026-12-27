import { firmDisplayName } from "@/lib/firm-name";
import { employeeSamples, interests } from "@/lib/bill-tie-sources";
import { campaignCompanies, campaignRecipients } from "@/lib/campaign-ties";
import { comparableGrowthPct } from "@/lib/comparability";
import { directoryFilters, directoryPeriods, hasReportedAmount, matchesChamber, withDirectoryDefaults, type DirectoryParams } from "@/lib/directory";
import { employerRecipients } from "@/lib/employer-campaigns";
import { isOrganization, objectivesFor, positionsFor } from "@/lib/evidence";
import { isOutsideFirmFiling } from "@/lib/firms";
import {
  filingsForCompany, previousPeriodId, snapshot, yoyPeriodId,
  type CompanyProfile, type Period,
} from "@/lib/snapshot";

function rangeLabel(periods: Period[]) {
  if (periods.length < 2) return periods[0]?.label;
  return `${periods[0].label} – ${periods.at(-1)?.label}`;
}

// Contributions cover the election cycle, independent of the lobbying filters.
export function profileCampaignTies(company: CompanyProfile) {
  if (company.orgType !== "tech-company") return null;
  const matches = (record: { company: string }) => isOrganization(record.company, company.slug);
  const entity = campaignCompanies.find((item) => isOrganization(item.slug, company.slug));
  const rows = entity ? campaignRecipients(entity.slug) : [];
  // A selected employee filing or personal asset is not a campaign total.
  const disclosures = [
    ...interests.filter(matches).map((record) => ({
      ...record, sources: [{ url: record.url, label: "House disclosure" }],
    })),
    ...employeeSamples.filter(matches),
  ];
  const employerCount = entity ? employerRecipients(entity.slug).count : 0;
  return { slug: company.slug, entity, rows, disclosures, employerCount };
}

export function profileHistory(company: CompanyProfile, params: DirectoryParams) {
  // Directory links supply their own chamber, while standalone profiles include agencies.
  const defaultScope = company.orgType === "tech-association" ? "tech-association"
    : company.orgType === "tech-company" || company.orgType === "venture" ? "tech-company" : "all";
  const filters = directoryFilters({
    ...withDirectoryDefaults(params),
    scope: params.scope ?? defaultScope,
    chamber: params.chamber ?? "any",
  });
  const { period, window, chamber } = filters;
  const history = directoryPeriods(period, "all");
  const selected = directoryPeriods(period, window);
  const selectedIds = new Set(selected.map((p) => p.id));
  const entry = (id?: string | null) => {
    if (!id || !hasReportedAmount(company.slug, id)) return undefined;
    const data = company.byPeriod[id];
    return data && matchesChamber(data, chamber) ? data : undefined;
  };
  const sum = (periods: Period[]) => {
    const matches = periods.flatMap(({ id }) => entry(id) ?? []);
    return matches.length ? matches.reduce((total, item) => total + item.amount, 0) : null;
  };
  const amounts = history.map(({ id, label }) => ({ periodId: id, label, amount: entry(id)?.amount ?? null }));
  const prior = previousPeriodId(period);
  const yoy = yoyPeriodId(period);
  const first = history[0]?.id;
  const current = entry(period);
  const filings = filingsForCompany(company.slug)
    .filter((filing) => selectedIds.has(filing.periodId) && matchesChamber(filing, chamber))
    .sort((a, b) => b.periodId.localeCompare(a.periodId) || (b.posted ?? "").localeCompare(a.posted ?? ""));
  const firms = new Map<string, { name: string; registrantName: string; amount: number | null; filingCount: number }>();
  const contacts = new Set<string>();
  for (const f of filings) {
    if (f.lobbiedHouse) contacts.add("U.S. House");
    if (f.lobbiedSenate) contacts.add("U.S. Senate");
    for (const agency of f.agencies) contacts.add(agency);
    if (!isOutsideFirmFiling(f)) continue;
    const name = f.registrantName.trim() || "Unknown firm";
    const firm = firms.get(name) ?? { name: firmDisplayName(name), registrantName: name, amount: null, filingCount: 0 };
    if (f.amountKind === "income" && f.amount != null) firm.amount = (firm.amount ?? 0) + f.amount;
    firm.filingCount++;
    firms.set(name, firm);
  }
  return {
    filters,
    allContactCount: filingsForCompany(company.slug).filter((f) => selectedIds.has(f.periodId)).length,
    amounts,
    amount: sum(selected),
    label: rangeLabel(selected),
    total: sum(history),
    historyLabel: rangeLabel(history),
    trailing: sum(directoryPeriods(period, "trailing4")),
    qoq: comparableGrowthPct(entry(prior), current),
    yoy: comparableGrowthPct(entry(yoy), current),
    growth: first !== period ? comparableGrowthPct(entry(first), current) : null,
    filings,
    firms: [...firms.values()].sort((a, b) => (b.amount ?? -1) - (a.amount ?? -1) || a.name.localeCompare(b.name)),
    contacts: [...contacts],
  };
}

/** For a year-only date, wait until the whole year is covered. */
export function datedByQuarter(date: string, period: string) {
  if (!/^\d{4}(-\d\d){0,2}$/.test(date)) return false;
  const [year, quarter] = period.split("-q");
  const cutoff = `${year}-${String(Number(quarter) * 3).padStart(2, "0")}`;
  return (date.length === 4 ? date + "-12" : date.slice(0, 7)) <= cutoff;
}

/** Historical views include only requests and statements already dated by that
 * quarter. Policy results always refer to the latest available evidence. */
export function profilePolicy(slug: string, period: string) {
  const historical = period !== snapshot.latestPeriodId;
  const inPeriod = (date: string) => !historical || datedByQuarter(date, period);
  return {
    historical,
    requests: objectivesFor(slug).filter((o) => inPeriod(o.date)),
    positions: positionsFor(slug).filter((p) => inPeriod(p.date)),
  };
}

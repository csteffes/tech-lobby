import { billSearchKey, billMatchesQuery } from "@/lib/bill-search";
import { bills, legislators, stageLabel } from "@/lib/congress";
import { issues } from "@/lib/evidence";
import { firmsForScope } from "@/lib/firms";
import { insightArchive } from "@/lib/insight-archive";
import { insightMatches } from "@/lib/insight-search";
import { nonprofits, nonprofitHref } from "@/lib/nonprofits";
import { orgTypeLabel } from "@/lib/format";
import { snapshot } from "@/lib/snapshot";

export type SearchHit = {
  type: "organization" | "nonprofit" | "firm" | "lawmaker" | "bill" | "issue" | "insight";
  id: string;
  title: string;
  subtitle: string;
  href: string;
};

export type SearchGroup = { type: SearchHit["type"]; label: string; hits: SearchHit[] };

const LABELS: Record<SearchHit["type"], string> = {
  organization: "Organizations",
  nonprofit: "Nonprofit funding",
  firm: "Lobbying firms",
  lawmaker: "Lawmakers",
  bill: "Bills",
  issue: "Policy issues",
  insight: "Network insights",
};

function includes(hay: string, needle: string): boolean {
  return hay.toLowerCase().includes(needle);
}

// The snapshot is static. Avoid rebuilding firm profiles from all filings on each keystroke.
const firmNames = firmsForScope("all").map(({ name, slug, registrantName }) => ({ name, slug, registrantName }));

export function searchSite(query: string, limitPerType = 6): SearchGroup[] {
  const needle = query.trim().toLowerCase();
  if (needle.length < 1) return [];
  const billKey = billSearchKey(query);

  const organizations: SearchHit[] = snapshot.companies
    .filter((company) => includes(`${company.name} ${company.aliases.join(" ")} ${company.slug}`, needle))
    .slice(0, limitPerType)
    .map((company) => ({
      type: "organization",
      id: company.slug,
      title: company.name,
      subtitle: orgTypeLabel(company.orgType),
      href: `/companies/${company.slug}`,
    }));

  const profiles: SearchHit[] = nonprofits
    .filter((org) => includes(`${org.name} ${org.alias} ${org.slug} nonprofit funding`, needle))
    .map((org) => ({
      type: "nonprofit",
      id: org.slug,
      title: org.name,
      subtitle: "Funding, lobbying and campaign records",
      href: nonprofitHref(org.slug),
    }));

  const firms: SearchHit[] = firmNames
    .filter((firm) => includes(`${firm.name} ${firm.registrantName} ${firm.slug}`, needle))
    .slice(0, limitPerType)
    .map((firm) => ({
      type: "firm",
      id: firm.slug,
      title: firm.name,
      subtitle: "Lobbying firm",
      href: `/firms/${firm.slug}`,
    }));

  const lawmakers: SearchHit[] = legislators
    .filter((person) => includes(`${person.name} ${person.state} ${person.chamber} ${person.slug}`, needle))
    .slice(0, limitPerType)
    .map((person) => ({
      type: "lawmaker",
      id: person.id,
      title: person.name,
      subtitle: `${person.chamber} · ${person.state}`,
      href: `/people/${person.slug}`,
    }));

  const billHits: SearchHit[] = bills
    .filter((bill) => billMatchesQuery(bill, needle))
    .sort((a, b) => Number(b.slug === billKey || b.number === needle) - Number(a.slug === billKey || a.number === needle))
    .slice(0, limitPerType)
    .map((bill) => ({
      type: "bill",
      id: bill.slug,
      title: `${bill.label} ${bill.title}`,
      subtitle: stageLabel(bill.stage),
      href: `/bills/${bill.slug}`,
    }));

  const issueHits: SearchHit[] = issues
    .filter((issue) => includes(`${issue.name} ${issue.slug} ${issue.proposition}`, needle))
    .slice(0, limitPerType)
    .map((issue) => ({
      type: "issue",
      id: issue.slug,
      title: issue.name,
      subtitle: issue.proposition,
      href: `/compare?issue=${encodeURIComponent(issue.slug)}`,
    }));

  const insights: SearchHit[] = insightArchive()
    .filter(({ summary }) => insightMatches(summary, query))
    .map(({ summary }) => ({
      type: "insight",
      id: summary.slug,
      title: summary.headline,
      subtitle: summary.category + " · " + summary.windowLabel,
      href: "/research/insights/" + summary.slug,
    }));

  const groups: SearchGroup[] = (
    [
      ["nonprofit", profiles],
      ["organization", organizations],
      ["firm", firms],
      ["lawmaker", lawmakers],
      ["bill", billHits],
      ["issue", issueHits],
      ["insight", insights],
    ] as const
  )
    .filter(([, hits]) => hits.length > 0)
    .map(([type, hits]) => ({ type, label: LABELS[type], hits: hits.slice(0, limitPerType) }));

  return groups;
}

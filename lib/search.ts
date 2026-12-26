import { bills, legislators } from "@/lib/congress";
import { issues, orgName, positionedOrgs } from "@/lib/evidence";
import { firmsForScope } from "@/lib/firms";
import { companyBySlug, snapshot } from "@/lib/snapshot";

export type SearchHit = {
  type: "organization" | "firm" | "lawmaker" | "bill" | "issue";
  id: string;
  title: string;
  subtitle: string;
  href: string;
};

export type SearchGroup = { type: SearchHit["type"]; label: string; hits: SearchHit[] };

const LABELS: Record<SearchHit["type"], string> = {
  organization: "Organizations",
  firm: "Lobbying firms",
  lawmaker: "Lawmakers",
  bill: "Bills",
  issue: "Policy issues",
};

function includes(hay: string, needle: string): boolean {
  return hay.toLowerCase().includes(needle);
}

export function searchSite(query: string, limitPerType = 6): SearchGroup[] {
  const needle = query.trim().toLowerCase();
  if (needle.length < 1) return [];

  const organizations: SearchHit[] = snapshot.companies
    .filter((company) => includes(`${company.name} ${company.aliases.join(" ")} ${company.slug}`, needle))
    .slice(0, limitPerType)
    .map((company) => ({
      type: "organization",
      id: company.slug,
      title: company.name,
      subtitle: company.orgType,
      href: `/companies/${company.slug}`,
    }));

  const firms: SearchHit[] = firmsForScope("all")
    .filter((firm) => includes(`${firm.name} ${firm.slug}`, needle))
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
    .filter((bill) => includes(`${bill.label} ${bill.title} ${bill.number} ${bill.slug}`, needle))
    .slice(0, limitPerType)
    .map((bill) => ({
      type: "bill",
      id: bill.slug,
      title: `${bill.label} ${bill.title}`,
      subtitle: bill.stage,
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

  const extraOrgs = positionedOrgs()
    .filter((org) => companyBySlug(org.slug) && includes(`${org.name} ${org.slug}`, needle) && !organizations.some((hit) => hit.id === org.slug))
    .slice(0, Math.max(0, limitPerType - organizations.length))
    .map((org) => ({
      type: "organization" as const,
      id: org.slug,
      title: org.name || orgName(org.slug),
      subtitle: org.slug,
      href: `/companies/${org.slug}`,
    }));

  const groups: SearchGroup[] = (
    [
      ["organization", [...organizations, ...extraOrgs]],
      ["firm", firms],
      ["lawmaker", lawmakers],
      ["bill", billHits],
      ["issue", issueHits],
    ] as const
  )
    .filter(([, hits]) => hits.length > 0)
    .map(([type, hits]) => ({ type, label: LABELS[type], hits: hits.slice(0, limitPerType) }));

  return groups;
}

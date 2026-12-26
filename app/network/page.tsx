import Link from "next/link";
import { NetworkExplorer, type NetEdge, type NetNode } from "@/components/network-explorer";
import { PageHeading } from "@/components/ui-bits";
import { evidence, kindLabel, orgHref, orgName } from "@/lib/evidence";
import { nonprofitForEntity, nonprofitHref } from "@/lib/nonprofits";
import { formatMoney } from "@/lib/format";

export const metadata = {
  title: "Influence network · Lobbied",
  description: "Documented funding, membership, employment and campaign relationships among AI companies, funders, associations, nonprofits and political committees.",
};

export default function NetworkPage() {
  const slugs = new Set<string>();
  for (const r of evidence.relationships) {
    slugs.add(r.from);
    slugs.add(r.to);
  }
  const nodes: NetNode[] = [...slugs].map((slug) => {
    const nonprofit = nonprofitForEntity(slug);
    return { slug, name: orgName(slug), href: nonprofit ? nonprofitHref(nonprofit.slug) : orgHref(slug) };
  }).sort((a, b) => a.name.localeCompare(b.name));
  const edges: NetEdge[] = evidence.relationships.map((r) => ({
    from: r.from,
    to: r.to,
    kind: r.kind,
    kindLabel: kindLabel(r.kind),
    amount: r.amount != null ? formatMoney(r.amount) : null,
    date: r.date,
    summary: r.summary,
    confidence: r.confidence,
    sources: r.sources,
  }));
  const disagreements = evidence.disagreements.map((d) => ({ entity: d.entity, organization: d.organization, summary: d.summary, sources: d.sources }));
  const initial = slugs.has("anthropic") ? "anthropic" : (nodes[0]?.slug ?? "");

  return (
    <main className="page-shell gap-6">
      <PageHeading title="Who funds, joins and employs whom">
        Explore documented funding, membership, jobs and campaign spending. A member may disagree with a trade group’s positions.
      </PageHeading>
      <Link href="/nonprofits" className="home-link">Explore nonprofit funding →</Link>
      <NetworkExplorer nodes={nodes} edges={edges} disagreements={disagreements} initial={initial} />
      <p className="max-w-3xl text-xs leading-5 text-muted-foreground">
        Coverage is partial. Amounts appear only when a filing or organization discloses them.
      </p>
    </main>
  );
}

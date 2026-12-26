import { NetworkExplorer, type NetEdge, type NetNode } from "@/components/network-explorer";
import { PageHeading } from "@/components/ui-bits";
import { evidence, kindLabel, orgHref, orgName } from "@/lib/evidence";
import { formatMoney } from "@/lib/format";

export const metadata = {
  title: "Influence network · Congress Tracker",
  description: "Documented funding, membership, employment and campaign relationships among AI companies, funders, associations, nonprofits and political committees.",
};

export default function NetworkPage() {
  const slugs = new Set<string>();
  for (const r of evidence.relationships) {
    slugs.add(r.from);
    slugs.add(r.to);
  }
  const nodes: NetNode[] = [...slugs].map((slug) => ({ slug, name: orgName(slug), href: orgHref(slug) })).sort((a, b) => a.name.localeCompare(b.name));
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
      <PageHeading eyebrow="Indirect influence" title="Who funds, joins and employs whom">
        Follow a documented relationship from one organization to the next. Funding, membership, employment and
        campaign spending are labeled separately. Belonging to a trade association does not mean agreeing with it,
        and a documented disagreement between linked organizations is shown when one is on record.
      </PageHeading>
      <NetworkExplorer nodes={nodes} edges={edges} disagreements={disagreements} initial={initial} />
      <p className="max-w-3xl text-xs leading-5 text-muted-foreground">
        The network covers relationships found in public records and cited on each line. It is not a complete map of
        every donation or membership. Amounts appear only when a filing or the organization disclosed them.
      </p>
    </main>
  );
}

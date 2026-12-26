import Link from "next/link";
import { PageHeading } from "@/components/ui-bits";
import { evidence } from "@/lib/evidence";

export const metadata = {
  title: "Research · Lobbied",
  description: "Positions, objectives, text comparisons, provisions, relationships, coverage and the revolving door.",
};

const GROUPS = [
  {
    title: "Policy",
    items: [
      { href: "/compare", title: "Compare positions", text: "Where organizations agree and disagree on each AI policy issue, with quotes." },
      { href: "/objectives", title: "Objectives and outcomes", text: "What organizations asked for, and what the text or decision shows afterward." },
      { href: "/timelines", title: "Position histories", text: "Dated statements showing how positions changed." },
    ],
  },
  {
    title: "Legislation",
    items: [
      { href: "/fingerprints", title: "Legislative fingerprints", text: "Company proposals set beside the legislative text that followed." },
      { href: "/provisions", title: "Provisions across bills", text: "Policy language followed from one bill into the next." },
      { href: "/burdens", title: "Who a bill covers", text: "Coverage, exemptions, thresholds, and both sides of the incumbency question." },
    ],
  },
  {
    title: "Relationships",
    items: [
      { href: "/network", title: "Influence network", text: "Funding, membership, employment and campaign relationships." },
      { href: "/door", title: "Revolving door", text: "Moves between government and the AI industry." },
    ],
  },
];

export default function ResearchPage() {
  const c = evidence.meta.counts;
  return (
    <main className="page-shell gap-6">
      <PageHeading eyebrow="Research" title="Follow the policy, not only the money">
        {c.positions} documented positions, {c.objectives} policy requests, {c.relationships} relationships,{" "}
        {c.provisions} provision histories, {c.burdens} bill coverage analyses and {c.moves} career moves. Each rests
        on a cited source.
      </PageHeading>
      {GROUPS.map((group) => (
        <section key={group.title} className="space-y-3">
          <h2 className="font-heading text-2xl font-extrabold">{group.title}</h2>
          <ul className="divide-y divide-border border-y">
            {group.items.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="block py-3 hover:text-foreground">
                  <p className="font-medium">{item.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{item.text}</p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}

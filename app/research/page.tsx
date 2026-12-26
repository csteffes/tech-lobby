import Link from "next/link";
import { PageHeading } from "@/components/ui-bits";
import { evidence } from "@/lib/evidence";

export const metadata = {
  title: "Research · Congress Tracker",
  description: "Positions, objectives, text comparisons, provisions, relationships, coverage and the revolving door.",
};

const SECTIONS = [
  { href: "/compare", title: "Compare positions", text: "Where organizations agree and disagree on each AI policy issue, with quotes." },
  { href: "/objectives", title: "Objectives and outcomes", text: "What organizations asked for, and what the text or decision shows afterward." },
  { href: "/fingerprints", title: "Legislative fingerprints", text: "Company proposals set beside the legislative text that followed." },
  { href: "/provisions", title: "Provisions across bills", text: "Policy language followed from one bill into the next." },
  { href: "/network", title: "Influence network", text: "Funding, membership, employment and campaign relationships." },
  { href: "/timelines", title: "Position histories", text: "Dated statements showing how positions changed." },
  { href: "/burdens", title: "Who a bill covers", text: "Coverage, exemptions, thresholds, and both sides of the incumbency question." },
  { href: "/door", title: "Revolving door", text: "Moves between government and the AI industry." },
  { href: "/watch", title: "Watchlist", text: "Follow organizations, bills, issues and provisions." },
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
      <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {SECTIONS.map((s) => (
          <li key={s.href}>
            <Link href={s.href} className="block h-full rounded-xl border p-4 hover:border-foreground/30">
              <p className="font-heading text-xl font-extrabold">{s.title}</p>
              <p className="mt-1 text-sm text-muted-foreground">{s.text}</p>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}

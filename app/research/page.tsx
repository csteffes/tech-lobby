import Link from "next/link";
import { PageHeading } from "@/components/ui-bits";
import { evidence } from "@/lib/evidence";

export const metadata = {
  title: "Research · Lobbied",
  description: "Compare AI policy positions, follow legislative text and explore relationships between government and industry.",
};

const GROUPS = [
  {
    title: "Policy",
    items: [
      { href: "/research/records", title: "Agency records", text: "Search AI Action Plan submissions, meetings and federal dockets." },
      { href: "/feed", title: "AI policy feed", text: "Follow the latest filings, bills, votes and policy decisions." },
      { href: "/compare", title: "Compare positions", text: "See where organizations disagree and read their statements." },
      { href: "/objectives", title: "Objectives and outcomes", text: "Compare requests with the decisions that followed." },
      { href: "/timelines", title: "Position histories", text: "Trace how companies changed their positions." },
    ],
  },
  {
    title: "Legislation",
    items: [
      { href: "/research/states", title: "State AI bills", text: "Search state proposals, check their status and follow the source legislation." },
      { href: "/research/hearings", title: "Congressional testimony", text: "Read hearing statements, witness affiliations and transcripts." },
      { href: "/bills/catalog", title: "Congressional catalog", text: "Look up measures beyond the tracked AI collection." },
      { href: "/fingerprints", title: "Legislative fingerprints", text: "Read company proposals alongside later bill text." },
      { href: "/provisions", title: "Provisions across bills", text: "Follow the same language from bill to bill." },
      { href: "/burdens", title: "Who a bill covers", text: "Check which rules, thresholds and exemptions apply." },
    ],
  },
  {
    title: "Relationships",
    items: [
      { href: "/research/lobbying-map", title: "The Lobbying Network", text: "Compare tech companies and venture firms to see which lobbying firms reported work for both in the same quarter." },
      { href: "/research/insights", title: "Network insights", text: "Explore the people, firms and bills connecting tech companies in federal lobbying reports." },
      { href: "/research/disclosures", title: "Registrations and contributions", text: "Look up registrations and semiannual lobbying reports." },
      { href: "/nonprofits", title: "Nonprofit funding", text: "See who funds nonprofits and explore their lobbying and political activity." },
      { href: "/network", title: "Follow the money", text: "Compare funding behind two PACs in the same race and explore the influence network." },
      { href: "/door", title: "Revolving door", text: "Track moves between government and the AI industry." },
    ],
  },
];

export default function ResearchPage() {
  const counts = evidence.meta.counts;
  return (
    <main className="page-shell gap-8">
      <PageHeading title="AI policy research">
        Explore {counts.positions} documented positions, {counts.objectives} policy requests and {counts.relationships} relationships.
        Each entry links to its sources.
      </PageHeading>
      <div className="grid gap-8 md:grid-cols-3">
        {GROUPS.map((group) => (
          <section key={group.title} className="space-y-3">
            <h2 className="font-heading text-xl font-extrabold">{group.title}</h2>
            <ul className="divide-y border-t">
              {group.items.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="group block py-4">
                    <p className="font-semibold text-primary underline-offset-2 group-hover:underline">{item.title}</p>
                    <p className="mt-1 text-sm leading-5 text-muted-foreground">{item.text}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-3 border-t pt-5 text-sm font-semibold text-primary">
        <Link href="/feed" className="underline-offset-2 hover:underline">Latest updates</Link>
        <a href="/feed.xml" className="underline-offset-2 hover:underline">RSS feed</a>
        <Link href="/method" className="underline-offset-2 hover:underline">Methodology</Link>
      </div>
    </main>
  );
}

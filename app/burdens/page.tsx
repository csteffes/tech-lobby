import Link from "next/link";
import { PageHeading, Pill } from "@/components/ui-bits";
import { evidence } from "@/lib/evidence";

export const metadata = {
  title: "Who a bill covers · Congress Tracker",
  description: "For major AI bills: who is covered, who is exempt, the thresholds, and the evidence on both sides of whether the rules favor large incumbents.",
};

export default function BurdensPage() {
  return (
    <main className="page-shell gap-6">
      <PageHeading eyebrow="Coverage and competitive effects" title="Who a bill covers, and who it exempts">
        For each bill: the stated purpose, who must comply, who is exempt, the thresholds written into the text, and
        the evidence on both sides of the question of whether the rules would weigh more heavily on smaller
        companies. No page here concludes that regulatory capture occurred.
      </PageHeading>
      <ul className="divide-y rounded-xl border">
        {evidence.burdens.map((b) => (
          <li key={b.id} className="space-y-1 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <Pill>{b.jurisdiction}</Pill>
              <span className="text-xs text-muted-foreground">{b.date}</span>
              {b.thresholds.length ? <span className="text-xs text-muted-foreground">{b.thresholds.length} thresholds</span> : null}
            </div>
            <Link href={`/burdens/${b.id}`} className="block text-sm font-semibold underline-offset-2 hover:underline">
              {b.bill}
            </Link>
            <p className="text-sm text-muted-foreground">{b.purpose}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}

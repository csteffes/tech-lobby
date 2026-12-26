import { formatDateShort } from "@/lib/format";
import Link from "next/link";
import { PageHeading, Pill } from "@/components/ui-bits";
import { evidence } from "@/lib/evidence";

export const metadata = {
  title: "Who a bill covers · Lobbied",
  description: "For major AI bills: who is covered, who is exempt, the thresholds, and the evidence on both sides of whether the rules favor large incumbents.",
};

export default function BurdensPage() {
  return (
    <main className="page-shell gap-6">
      <PageHeading title="Who a bill covers">
        Compare requirements, exemptions and thresholds. See the evidence on how compliance costs could affect smaller companies.
      </PageHeading>
      <ul className="divide-y border-t">
        {evidence.burdens.map((b) => (
          <li key={b.id} className="space-y-1 py-4">
            <div className="flex flex-wrap items-center gap-2">
              <Pill>{b.jurisdiction}</Pill>
              <span className="text-xs text-muted-foreground">{formatDateShort(b.date)}</span>
              {b.thresholds.length ? <span className="text-xs text-muted-foreground">{b.thresholds.length} {b.thresholds.length === 1 ? "threshold" : "thresholds"}</span> : null}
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

import Link from "next/link";
import { FollowButton } from "@/components/follow-button";
import { PageHeading, Pill } from "@/components/ui-bits";
import { evidence, issueName } from "@/lib/evidence";

export const metadata = {
  title: "Provisions across bills · Congress Tracker",
  description: "Policy provisions followed from the bill where they started through later bills, amendments and enacted law.",
};

export default function ProvisionsPage() {
  return (
    <main className="page-shell gap-6">
      <PageHeading eyebrow="Legislative migration" title="Follow a provision, not a bill number">
        A provision can leave its original bill and reappear in another bill, an amendment, a defense bill or a
        later Congress. Each history below lists every documented stop, with the text and the source.
      </PageHeading>
      <ul className="divide-y rounded-xl border">
        {evidence.provisions.map((p) => (
          <li key={p.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Pill tone={p.status === "law" ? "good" : p.status === "removed" || p.status === "failed" ? "bad" : "info"}>{p.status}</Pill>
                <span className="text-xs text-muted-foreground">{issueName(p.issue)}</span>
                <span className="text-xs text-muted-foreground">{p.steps.length} steps</span>
              </div>
              <Link href={`/provisions/${p.id}`} className="block text-sm font-semibold underline-offset-2 hover:underline">
                {p.name}
              </Link>
              <p className="text-sm text-muted-foreground">{p.summary}</p>
            </div>
            <FollowButton kind="provision" slug={p.id} name={p.name} />
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">
        Word-for-word matches between AI bills and the large defense and budget bills are listed on each{" "}
        <Link href="/bills" className="underline-offset-2 hover:underline">
          bill page
        </Link>
        .
      </p>
    </main>
  );
}

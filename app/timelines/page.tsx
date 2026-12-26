import Link from "next/link";
import { PageHeading, Pill } from "@/components/ui-bits";
import { evidence, issueName, orgName } from "@/lib/evidence";

export const metadata = {
  title: "Position histories · Congress Tracker",
  description: "Dated statements, testimony, filings and votes showing how positions on AI policy changed, with sources.",
};

export default function TimelinesPage() {
  return (
    <main className="page-shell gap-6">
      <PageHeading eyebrow="How positions changed" title="Position histories">
        Each history puts statements in date order with the quotes and sources. Where money, lobbying or votes fall
        near a change, they are listed as events. Appearing close together in time does not show that one caused the
        other.
      </PageHeading>
      <ul className="divide-y rounded-xl border">
        {evidence.timelines.map((t) => (
          <li key={t.id} className="space-y-1 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <Pill>{issueName(t.issue)}</Pill>
              <span className="text-xs text-muted-foreground">{orgName(t.subject)}</span>
              {t.shift ? <Pill tone="info">Position changed</Pill> : null}
            </div>
            <Link href={`/timelines/${t.id}`} className="block text-sm font-semibold underline-offset-2 hover:underline">
              {t.title}
            </Link>
            {t.shift ? <p className="text-sm text-muted-foreground">{t.shift}</p> : null}
          </li>
        ))}
      </ul>
    </main>
  );
}

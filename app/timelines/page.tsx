import Link from "next/link";
import { PageHeading, Pill } from "@/components/ui-bits";
import { evidence, issueName, orgName } from "@/lib/evidence";

export const metadata = {
  title: "Position histories · Lobbied",
  description: "Dated statements, testimony, filings and votes showing how positions on AI policy changed, with sources.",
};

export default function TimelinesPage() {
  return (
    <main className="page-shell gap-6">
      <PageHeading title="Position histories">
        Read statements in date order alongside lobbying, donations and votes. Timing alone can’t explain a change in position.
      </PageHeading>
      <ul className="divide-y border-t">
        {evidence.timelines.map((t) => (
          <li key={t.id} className="space-y-1 py-4">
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

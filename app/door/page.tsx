import { OrgLink } from "@/components/org-link";
import { Sources } from "@/components/sources";
import { PageHeading, Pill, Stat } from "@/components/ui-bits";
import { evidence, issueName } from "@/lib/evidence";

export const metadata = {
  title: "Revolving door · Lobbied",
  description: "People who moved between government and AI companies, lobbying firms, venture firms and advocacy groups, with sources.",
};

function knownDate(value: string | null | undefined) {
  return Boolean(value && value !== "unknown");
}

export default function DoorPage() {
  const moves = [...evidence.moves].sort((a, b) => String(b.privateDates).localeCompare(String(a.privateDates)));
  const toIndustry = moves.filter((m) => m.direction === "government-to-industry").length;

  return (
    <main className="page-shell gap-6">
      <PageHeading title="The revolving door">
        Follow moves between government and industry. Sources document both jobs. A move alone says nothing about a person’s actions in office.
      </PageHeading>
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Documented moves" value={moves.length} />
        <Stat label="Government to industry" value={toIndustry} />
        <Stat label="Industry to government" value={moves.length - toIndustry} />
      </section>
      <ul className="divide-y border-t">
        {moves.map((m, i) => (
          <li key={`${m.person}-${i}`} className="space-y-1.5 py-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">{m.person}</span>
              <Pill tone={m.direction === "government-to-industry" ? "info" : "neutral"}>
                {m.direction === "government-to-industry" ? "Government to industry" : "Industry to government"}
              </Pill>
              {m.confidence === "reported" ? <Pill>News report</Pill> : null}
            </div>
            <p className="text-sm leading-6">
              {m.governmentRole}, {m.governmentOrg}
              {knownDate(m.governmentDates) ? ` (${m.governmentDates})` : ""} · {m.privateRole} at{" "}
              <OrgLink slug={m.privateOrg} />
              {knownDate(m.privateDates) ? ` (${m.privateDates})` : ""}.
            </p>
            {m.responsibility ? <p className="text-sm leading-6 text-muted-foreground">{m.responsibility}</p> : null}
            {m.issues.length ? <p className="text-xs text-muted-foreground">Policy areas: {m.issues.map(issueName).join(", ")}</p> : null}
            {m.clients.length ? <p className="text-xs text-muted-foreground">Lobbying clients: {m.clients.join(", ")}</p> : null}
            <Sources sources={m.sources} />
          </li>
        ))}
      </ul>
    </main>
  );
}

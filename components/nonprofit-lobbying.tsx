import Link from "next/link";
import { formatDateShort } from "@/lib/format";
import { PartyMark } from "@/components/party-mark";
import { SourceLink } from "@/components/ui-bits";
import { billLabel, legislatorById } from "@/lib/congress";
import type { NonprofitFiling } from "@/lib/nonprofit-lobbying";
import { filingValue, quarterName } from "@/lib/nonprofit-records";
import { withQuery } from "@/lib/query";

type Activity = NonprofitFiling["activities"][number];

function Contacts({ ids }: { ids: string[] }) {
  if (!ids.length) return null;
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1">
      {ids.map((id) => {
        const person = legislatorById(id);
        return person && (
          <Link key={id} href={"/people/" + person.slug} className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline">
            <PartyMark party={person.party} />{person.name}
          </Link>
        );
      })}
    </div>
  );
}

function Issue({ activity, full = false }: { activity: Activity; full?: boolean }) {
  const abbreviated = !full && !!activity.aiDescription;
  return (
    <div className="space-y-1.5">
      {full && <h4 className="font-semibold">{activity.issue || activity.code}</h4>}
      <p className="whitespace-pre-line">{abbreviated ? activity.aiDescription : activity.description}</p>
      {activity.entities.length > 0 && (
        <p className="text-[13px] text-muted-foreground">Chambers and agencies listed · {activity.entities.join(", ")}</p>
      )}
      <Contacts ids={abbreviated ? activity.aiMemberIds : activity.memberIds} />
      {!abbreviated && activity.billSlugs.length > 0 && (
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {activity.billSlugs.map((id) => (
            <Link key={id} className="home-link" href={"/bills/" + id}>{billLabel(id)} →</Link>
          ))}
        </div>
      )}
    </div>
  );
}

function Report({ filing, expanded }: { filing: NonprofitFiling; expanded: boolean }) {
  const { amountKind, registrantLabel, activities, documentUrl, firmSlug, periodId } = filing;
  // A single LD-2 can repeat the same description and contacts under multiple issue codes.
  const ai = activities.filter((issue) => issue.ai).filter((a, i, all) =>
    all.findIndex((b) => a.description === b.description && a.entities.join() === b.entities.join()) === i);
  const additional = activities.filter((issue) => !issue.ai || issue.aiDescription);
  const lobbyists = [...new Set(activities.flatMap((issue) => issue.lobbyists))];
  const firm = firmSlug && withQuery("/firms/" + firmSlug, { period: filing.firmPeriod, scope: "all", chamber: "any" });
  return (
    <details id={"filing-" + filing.uuid} open={expanded} className="group/report text-sm leading-[1.55]">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 py-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 grow">
          <span className="font-semibold">{quarterName(periodId)}</span>
          {filing.amended && <span className="text-xs text-muted-foreground"> · Amended</span>}
          <span className="block text-muted-foreground">{amountKind === "expenses" ? "In-house expenses" : registrantLabel}</span>
        </span>
        <span className="max-w-[40%] shrink-0 text-right font-semibold tabular-nums">{filingValue(filing)}</span>
        <span aria-hidden="true" className="text-lg text-primary group-open/report:hidden">+</span>
        <span aria-hidden="true" className="hidden text-lg text-primary group-open/report:inline">−</span>
      </summary>
      <div className="space-y-3 pb-4">
        <p className="text-[13px] text-muted-foreground">
          {amountKind === "income" ? "Firm income" : "Client expenses"} across all issues
          {filing.terminationDate && " · Engagement ended " + formatDateShort(filing.terminationDate)}
        </p>
        {ai.map((a, i) => <Issue key={i} activity={a} />)}
        {!activities.length && <p>No lobbying activity reported.</p>}
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-[13px] font-semibold">
          <SourceLink href={documentUrl}>Lobbying report ↗</SourceLink>
          {firm && <Link className="home-link" href={firm}>Firm profile →</Link>}
        </div>
        {additional.length > 0 && (
          <details open={!ai.length}>
            <summary className="cursor-pointer py-1 text-sm font-semibold">
              {ai.length ? "Other issues in this filing" : "Reported issues"}
            </summary>
            <div className="space-y-4 pt-2">
              {additional.map((a, i) => <Issue key={i} activity={a} full />)}
            </div>
          </details>
        )}
        {lobbyists.length > 0 && (
          <details>
            <summary className="cursor-pointer font-semibold">Lobbyists on this report ({lobbyists.length})</summary>
            <p className="mt-2">{lobbyists.join(" · ")}</p>
          </details>
        )}
      </div>
    </details>
  );
}

export function Lobbying({ ai, other }: { ai: NonprofitFiling[]; other: NonprofitFiling[] }) {
  return (
    <section id="lobbying" className="min-w-0 wrap-anywhere">
      <h2 className="mb-2 font-heading text-2xl font-extrabold">AI lobbying</h2>
      {ai.length === 0 && (
        <p className="border-t py-4 text-sm text-muted-foreground">No AI report matched the records reviewed for this period.</p>
      )}
      {ai.length > 0 && (
        <div className="divide-y border-y">
          <Report key={ai[0].uuid} filing={ai[0]} expanded />
          {ai.length <= 4 && ai.slice(1).map((filing) => (
            <Report key={filing.uuid} filing={filing} expanded={false} />
          ))}
          {ai.length > 4 && (
            <details>
              <summary className="cursor-pointer py-4 text-sm font-semibold">More AI lobbying reports ({ai.length - 1})</summary>
              <div className="divide-y border-t">
                {ai.slice(1).map((filing) => <Report key={filing.uuid} filing={filing} expanded={false} />)}
              </div>
            </details>
          )}
        </div>
      )}
      {other.length > 0 && (
        <details className="border-b">
          <summary className="cursor-pointer py-4 text-sm font-semibold">Additional federal filings ({other.length})</summary>
          <div className="divide-y border-t">
            {other.map((filing) => <Report key={filing.uuid} filing={filing} expanded={false} />)}
          </div>
        </details>
      )}
    </section>
  );
}

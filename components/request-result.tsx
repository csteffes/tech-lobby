import Link from "next/link";
import { OrgLink } from "@/components/org-link";
import { formatDateShort } from "@/lib/format";
import { SourceLink } from "@/components/ui-bits";
import { withQuery } from "@/lib/query";
import type { DirectoryFilters } from "@/lib/directory";
import { issueName, latestPolicySource, outcomeLabel, stageLabel, type Objective } from "@/lib/evidence";

export function RequestResult({ request }: { request: Objective }) {
  const source = latestPolicySource(request);
  return (
    <dl className="space-y-1 text-sm">
      <div>
        <dt className="text-xs text-muted-foreground">{request.textSubject ?? "Text result"}</dt>
        <dd className="font-medium">{outcomeLabel(request.textOutcome)}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">{request.stageSubject ?? "Policy status"}</dt>
        <dd className="font-medium">{stageLabel(request.stage)}</dd>
        {source ? <dd className="mt-1 text-xs"><SourceLink href={source.url}>Record · {formatDateShort(source.date)}</SourceLink></dd> : null}
      </div>
    </dl>
  );
}

export function RequestRow({ request, filters }: { request: Objective; filters?: DirectoryFilters }) {
  const href = withQuery(`/objectives/${request.id}`, filters ? { ...filters, tab: "positions" } : {});
  const source = request.sources[0];
  return (
    <li className="grid gap-3 py-4 [overflow-wrap:anywhere] md:grid-cols-[1fr_12rem] md:gap-8">
      <div className="space-y-1.5 text-sm leading-6">
        <p className="text-xs text-muted-foreground">
          {!filters ? <><OrgLink slug={request.entity} /> · </> : null}
          {formatDateShort(request.date)} · {issueName(request.issue)}
        </p>
        <Link href={href} className="block font-medium underline-offset-2 hover:underline">
          {request.request}
        </Link>
        <p className="text-xs leading-5 text-muted-foreground">
          {request.vehicle}
          {source ? <> · <SourceLink href={source.url}>Request source</SourceLink></> : null}
          {" · "}<Link className="text-primary underline-offset-2 hover:underline" href={href}>Review evidence →</Link>
        </p>
      </div>
      <RequestResult request={request} />
    </li>
  );
}

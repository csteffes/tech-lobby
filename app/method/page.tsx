import { Suspense } from "react";
import { PageHeading } from "@/components/ui-bits";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadingState } from "@/components/loading-state";
import { overviewBroaderCount, overviewCongressCount } from "@/lib/counts";
import { formatCompactMoney, formatMoney, scopeLabel } from "@/lib/format";
import { periodLabel, resolvePeriod, resolveScope, snapshot, totalFor } from "@/lib/snapshot";

export const metadata = {
  title: "Method · Lobbied",
  description: "How Lobbied counts federal lobbying filings that discuss AI.",
};

export default function MethodPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; scope?: string }>;
}) {
  return (
    <Suspense fallback={<LoadingState label="Loading methodology…" />}>
      <MethodContent searchParams={searchParams} />
    </Suspense>
  );
}

async function MethodContent({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; scope?: string }>;
}) {
  const params = await searchParams;
  const periodId = resolvePeriod(params.period);
  const scope = resolveScope(params.scope);
  const current = totalFor("ai", periodId, scope);
  const congress = overviewCongressCount(periodId, scope);
  const broader = overviewBroaderCount(periodId, scope);

  return (
    <main className="page-shell gap-6">
      <PageHeading eyebrow="Method" title="How the totals are built">
        The source is the public Lobbying Disclosure Act database. The snapshot was
        retrieved {snapshot.retrievedAt ?? "on a date that will appear after the next refresh"}.
      </PageHeading>

      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle>
            Selected view: {scopeLabel(scope)}, {periodLabel(periodId)}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-6 text-muted-foreground">
          <p>
            Congress-contact total:{" "}
            <span className="font-medium text-foreground tabular-nums">{formatMoney(current?.congressAmount ?? 0)}</span>
            {" · "}
            {congress.label}. {congress.method}
          </p>
          <p>
            Broader total, including organizations whose AI filings did not report House or Senate contact:{" "}
            <span className="font-medium text-foreground tabular-nums">{formatCompactMoney(current?.amount ?? 0)}</span>
            {" · "}
            {broader.label}. {broader.method}
          </p>
          <p>
            These counts differ from Trends and the Companies directory when the quarter, chamber-contact rule, or
            all-time universe is different. Identical scopes are labeled the same way.
          </p>
        </CardContent>
      </Card>

      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle>What counts as AI lobbying</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-6 text-muted-foreground">
          <p>
            Quarterly LD-2 reports list a client, a registrant, issue areas, the
            government entities contacted (such as the House of Representatives, the
            Senate, and federal agencies), and one dollar figure for the whole filing.
            Outside lobbying firms report income from the client; organizations with
            in-house lobbyists report their own total lobbying expenses. The filing
            does not split that amount across issues.
          </p>
          <p>
            Lobbied searches the specific-issue text and keeps a filing when
            that text mentions artificial intelligence, machine learning, generative AI,
            large language models, foundation models, or the standalone term AI. The
            dollar figure attached to the organization is its reconciled quarterly total
            on those AI-matched filings.
          </p>
        </CardContent>
      </Card>

      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle>Company consolidation &amp; avoiding double counting</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-6 text-muted-foreground">
          <p>
            Amendments replace earlier reports for the same registrant, client, year,
            and quarter. Because outside firms often register the same company under
            slightly different spellings (for example, &ldquo;Meta Platforms, Inc.&rdquo;
            and &ldquo;Meta Platforms, Inc. and Various Subsidiaries&rdquo;), Lobbied
            consolidates client aliases into one parent company profile.
          </p>
          <p>
            When a consolidated company files its own quarterly expense report, that
            expense figure is used as its quarterly total because federal rules require
            in-house filers to include outside lobbying firm fees in their reported
            expenses. Otherwise, the quarterly total is the sum of income reported by
            outside firms.
          </p>
          <p>
            The firms pages rank outside registrants by the income they reported on
            filings that discuss AI. That income is the firm&apos;s fee for every issue
            in the filing. It is not added on top of a client&apos;s in-house total.
            Disclosures do not record whether a firm changed a bill or a vote, so the
            site does not publish a win rate.
          </p>
        </CardContent>
      </Card>

      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle>Tech companies vs. trade groups &amp; other filers</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-6 text-muted-foreground">
          <p>
            Many non-tech associations and conglomerates mention AI inside large
            multi-issue filings. To keep the rankings focused on the technology sector,
            organizations are classified into <strong>Tech companies</strong>,{" "}
            <strong>Tech trade groups</strong>, and <strong>Other organizations</strong>.
            You can switch scopes at any time on the Overview and Companies pages.
          </p>
          <p>
            House and Senate badges come directly from the{" "}
            <code className="rounded bg-muted px-1 py-0.5 text-xs">government_entities</code>{" "}
            field on matched LD-2 lobbying activities. Note that LD-2 reports disclose
            contact with the House or Senate as a chamber, not individual members of
            Congress.
          </p>
        </CardContent>
      </Card>

      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle>Campaign money</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-6 text-muted-foreground">
          <p>
            Campaign figures come from Federal Election Commission bulk files for the 2025–2026 cycle. Super PAC
            independent expenditures drop filings that a later amendment replaced. Transfers between tracked
            committees are shown once and are not added again when the receiving committee spends the money.
            Corporate PAC gifts to candidates, contributions by people who list a company as employer, and
            contributions by named executives are reported separately from each other and from lobbying totals.
          </p>
          <p>
            A committee&apos;s summary total and the sum of its itemized records can differ. When they do, the
            committee page shows both. A gift reported to the FEC is not evidence of a position on any bill.
          </p>
        </CardContent>
      </Card>

      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle>Bills, votes and text</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-6 text-muted-foreground">
          <p>
            Bills come from GovInfo bill status and text for the 119th Congress. A bill is included when its title
            names artificial intelligence or a close term, or when the Library of Congress tagged it and its title or
            summary discusses AI. Roll calls come from the House Clerk and the Senate. Members come from the
            unitedstates project&apos;s legislator file.
          </p>
          <p>
            Text migration compares eight-word sequences. A passage that appears in more than six bills is treated as
            common drafting language and ignored. Companion bills are listed separately. Shared text shows that
            language moved. It does not show who moved it.
          </p>
        </CardContent>
      </Card>

      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle>Positions, requests and outcomes</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-6 text-muted-foreground">
          <p>
            Positions, policy requests, text comparisons, relationships, provision histories, bill coverage and career
            moves are curated from cited documents. A quote is published only after a script finds it in the cited
            source. Records that rest on news reports are labeled as reports. Records that could harm a named person
            and do not rest on a primary source are held back.
          </p>
          <p>
            When a requested change later appears in a bill, the site says the change was adopted in the text. It does
            not say the organization caused the change unless a source says so. Outcome rates describe the curated
            sample, which is not every request any organization made.
          </p>
        </CardContent>
      </Card>

      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle>Limits &amp; citation</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-6 text-muted-foreground">
          <p>
            Because a filing reports one dollar figure, an AI mention inside a broader
            lobbying report still carries that filing&apos;s full amount. The tracker
            measures lobbying activity that discusses AI; it does not isolate an
            AI-only share of a multi-issue budget.
          </p>
          <p>
            Amounts are the good-faith estimates reported to Congress, usually rounded
            to the nearest $10,000. {snapshot.citation}
          </p>
        </CardContent>
      </Card>
    </main>
  );
}

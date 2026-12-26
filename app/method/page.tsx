import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { snapshot } from "@/lib/snapshot";

export default function MethodPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div className="space-y-3">
        <p className="text-sm font-semibold text-muted-foreground">Method</p>
        <h1 className="font-heading text-4xl leading-[0.95] font-extrabold sm:text-5xl">How the totals are built</h1>
        <p className="text-muted-foreground">
          The source is the public Lobbying Disclosure Act database. The snapshot was
          retrieved {snapshot.retrievedAt ?? "on a date that will appear after the next refresh"}.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>What a filing reports</CardTitle>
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
            Congress Tracker searches the specific-issue text, then keeps a filing when
            that text matches one of the seven technology categories. The dollar figure
            attached to the category is the organization&apos;s reconciled quarterly total.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Company consolidation &amp; avoiding double counting</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-6 text-muted-foreground">
          <p>
            Amendments replace earlier reports for the same registrant, client, year,
            and quarter. Because outside firms often register the same company under
            slightly different spellings (for example, &ldquo;Meta Platforms, Inc.&rdquo;
            and &ldquo;Meta Platforms, Inc. and Various Subsidiaries&rdquo;), Congress
            Tracker consolidates client aliases into one parent company profile.
          </p>
          <p>
            When a consolidated company files its own quarterly expense report, that
            expense figure is used as its quarterly total because federal rules require
            in-house filers to include outside lobbying firm fees in their reported
            expenses. Otherwise, the quarterly total is the sum of income reported by
            outside firms.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Tech companies vs. trade groups &amp; other filers</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-6 text-muted-foreground">
          <p>
            Many non-tech associations and conglomerates mention AI, cybersecurity, or
            broadband inside large multi-issue filings. To keep the rankings focused on
            the technology sector, organizations are classified into{" "}
            <strong>Tech companies</strong>, <strong>Tech trade groups</strong> (such
            as CTIA, NCTA, SIIA, ITI, and SIA), and <strong>Other organizations</strong>.
            You can switch scopes at any time on the Overview, Category, and Companies
            pages.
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

      <Card>
        <CardHeader>
          <CardTitle>Limits &amp; citation</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-6 text-muted-foreground">
          <p>
            Category totals overlap when one organization lobbies on more than one
            technology in the same quarter. Adding category totals together will count
            multi-category companies more than once.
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

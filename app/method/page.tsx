import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { snapshot } from "@/lib/snapshot";

export default function MethodPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div className="space-y-2">
        <h1 className="font-heading text-4xl tracking-tight">How the totals are built</h1>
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
            Quarterly LD-2 reports list a client, a registrant, issue areas, and one
            dollar figure for the whole filing. Outside lobbying firms report income
            from the client. Organizations with in-house lobbyists report their own
            lobbying expenses. The filing does not split that amount across issues.
          </p>
          <p>
            Congress Tracker searches the specific-issue text, then keeps a filing when
            that text matches one of the seven technology categories. The dollar figure
            attached to the category is the filing&apos;s full quarterly amount.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>How client totals avoid double counting</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-6 text-muted-foreground">
          <p>
            Amendments replace earlier reports for the same registrant, client, year,
            and quarter. If a client filed its own expense report for that quarter,
            the client total uses those expenses. Otherwise the client total is the sum
            of income reported by outside firms.
          </p>
          <p>
            A client is included in every category named on its kept filings for that
            quarter. Adding category totals together will count some clients more than
            once.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Limits</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-6 text-muted-foreground">
          <p>
            Matching depends on the words filers wrote. A filing that selected a
            technology issue code but never used the category language will be missed.
            A filing that mentioned a category in passing is included at its full
            quarterly amount.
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

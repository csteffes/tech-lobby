import { SourceCoverage } from "@/components/source-coverage";
import { congressLabel } from "@/lib/congress";
import { formatDateShort } from "@/lib/format";
import { Suspense } from "react";
import { PageHeading } from "@/components/ui-bits";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadingState } from "@/components/loading-state";
import Link from "next/link";
import { directoryFilters, directoryPeriods, directoryRows, type DirectoryParams } from "@/lib/directory";
import { withQuery } from "@/lib/query";
import { formatMoney, scopeLabel } from "@/lib/format";
import { periodLabel, snapshot } from "@/lib/snapshot";

export const metadata = {
  title: "Method · Lobbied",
  description: "How Lobbied counts federal lobbying filings that discuss AI.",
};

export default function MethodPage({
  searchParams,
}: {
  searchParams: Promise<DirectoryParams>;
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
  searchParams: Promise<DirectoryParams>;
}) {
  const { period, scope, window } = directoryFilters(await searchParams);
  const selection = { period, scope, window: window === "quarter" ? undefined : window };
  const periods = directoryPeriods(period, window);
  const dates = periods.length > 1 ? `${periods[0].label} – ${periodLabel(period)}` : periodLabel(period);
  const totals = (chamber: "congress" | "any") => {
    const rows = directoryRows(directoryFilters({ ...selection, chamber }));
    return { count: rows.length, amount: rows.reduce((sum, row) => sum + row.amount, 0) };
  };
  const congress = totals("congress");
  const broader = totals("any");

  return (
    <main className="page-shell gap-6">
      <PageHeading title="How we count">
        We use federal lobbying reports from <a href={snapshot.sourceUrl} className="text-primary underline underline-offset-2">LDA.gov</a>
        {snapshot.retrievedAt ? `, retrieved ${formatDateShort(snapshot.retrievedAt)}` : ""}. Each total covers all issues in the report.
      </PageHeading>

      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle>
            {scope === "tech-association" ? "Tech trade groups" : scopeLabel(scope)} · {dates}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-6 text-muted-foreground">
          <p>
            <strong className="text-foreground">{formatMoney(congress.amount)}</strong> across{" "}
            <Link className="text-primary underline underline-offset-2" href={withQuery("/companies", { ...selection, chamber: "congress" })}>
              {congress.count} organizations
            </Link>{" "}
            whose AI filings report contact with the House or Senate.
          </p>
          <p>
            <strong className="text-foreground">{formatMoney(broader.amount)}</strong> across{" "}
            <Link className="text-primary underline underline-offset-2" href={withQuery("/companies", { ...selection, chamber: "any" })}>
              {broader.count} organizations
            </Link>{" "}
            including those that reported no contact with Congress.
          </p>
          <p>
            Chamber filters select organizations by contact and keep their full quarterly total.
            Filing counts include only disclosures that meet the filter. Trends distinguishes all filers from those with positive totals.
          </p>
        </CardContent>
      </Card>

      <SourceCoverage />

      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle>What counts as AI lobbying</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-6 text-muted-foreground">
          <p>
            Quarterly LD-2 reports list a client, a registrant, issue areas, the
            government entities contacted (such as the House of Representatives, the
            Senate, and federal agencies), and one dollar figure for the whole filing.
            Outside lobbying firms report income from the client. Organizations with
            in-house lobbyists report their own total lobbying expenses. The filing
            does not split that amount across issues.
          </p>
          <p>
            Lobbied searches the specific-issue text and keeps a filing when
            that text mentions artificial intelligence, machine learning, generative AI,
            large language models (LLM or LLMs), foundation models, or the standalone term AI. The
            dollar figure attached to the organization is its reconciled quarterly total
            on those AI-matched filings. A mention in the client description alone does not qualify.
            We check House XML and reconcile the records with LDA filings. We use the printed form to
            resolve missing activity pages. Registrations and semiannual contribution reports stay separate.
            A below-threshold checkbox gives an upper bound only. Amounts cover every issue on a qualifying report.
            Expense reporting methods may use different tax definitions.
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
          <CardTitle>Scopes and comparisons</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-6 text-muted-foreground">
          <p>
            Tech on the homepage covers technology companies and venture firms, the same group labeled Tech in the directory.
            All organizations also includes trade groups, other businesses, universities and nonprofits.
            The directory lets you explore tech trade groups separately or alongside tech companies and venture firms.
          </p>
          <p>
            House and Senate labels come from the government entities on AI disclosures. A chamber listing alone
            doesn’t identify a specific member. Both chambers are included unless the directory says otherwise.
          </p>
          <p>
            We compare organization totals when both quarters have a reported amount on the same basis and
            the earlier amount is positive. An undisclosed amount is different from a reported zero.
            The homepage highlights the largest absolute dollar change among comparable organizations.
          </p>
          <p>
            A four-quarter total requires four quarters of coverage. Comparing two such totals requires eight.
            Changes in the overall total also reflect organizations entering or leaving the group.
          </p>
        </CardContent>
      </Card>

      <section id="nonprofits" className="max-w-3xl space-y-3 text-sm leading-6 text-muted-foreground">
        <h2 className="font-heading text-xl font-bold text-foreground">Nonprofit funding</h2>
        <p>
          <Link href="/nonprofits" className="text-primary underline">Nonprofit profiles</Link> draw on donor lists,
          grants, company announcements and federal disclosures. The list is selective. A supporter tier gives a range.
          A pledge or announcement can precede payment. We keep the stated donor, including any foundation,
          separate from associated companies. We name founders and executives only with public evidence of their gifts and roles.
        </p>
        <p>
          Employee giving is grouped by employer. We show a combined figure when the source combines gifts and matching funds.
          Program totals across many charities cannot tell us how much one recipient received. Older and undated records
          appear separately from the selected years.
        </p>
        <p>
          Quarterly lobbying reports (LD-2) cover all issues in a filing. We show AI first and keep each amount with
          its filing. Outside fees may already be included in a client’s expenses. A chamber listed as a contact
          does not identify an individual lawmaker. A firm’s political action committee (PAC) reports its own activity.
          We treat a campaign receipt and an outside group’s independent spending as different transactions.
        </p>
        <p>
          A shared organization or date alone cannot establish how a gift was spent. We attribute a specific use
          only when the source documents it. Each profile links to the records and identifies gaps in coverage.
        </p>
      </section>

      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle><span id="financial-network" className="scroll-mt-28">Campaign money</span></CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-6 text-muted-foreground">
          <p>
            We use Federal Election Commission bulk files and original campaign reports by cycle.
            For independent spending, we reconcile periodic Schedule E transactions against committee totals,
            excluding superseded versions and memo items. Rapid notices are separate. We check receipt purposes
            before counting organizational contributions. Ad revenue, offsets and unresolved receipts stay out. Transfers between tracked
            committees are identified by FEC committee ID and excluded from outside receipts. The cash figure
            is the closing balance at the end of the reporting period in the{" "}
            <a className="text-primary" href="https://www.fec.gov/campaign-finance-data/pac-and-party-summary-file-description/">FEC committee summary</a>.
            We report PAC contributions separately from lobbying. Employee totals may include named executives,
            so adding the two categories would double count gifts.
          </p>
          <p>
            The financial network separates affiliated PAC checks, executives’ personal gifts, a parent’s PAC
            and independent spending. A parent’s checks count only during documented ownership. SpaceXSI shows
            Elon Musk’s founder ties across the cycle separately from SpaceX PAC checks since February 2, 2026.
            If a PAC reports a missing or obsolete candidate ID, we use the recipient committee only when the
            FEC links it to a single authorized House or Senate candidate. We retain the reported ID for review.
          </p>
          <p>
            For outside spending we follow selected corporate or executive receipts and up to one documented
            committee transfer. A receipt is an example, before any refunds. We count a committee once per race
            and direction across the full cycle, even if spending preceded a gift. We keep support and opposition
            separate and never attribute spending against an opponent to the other candidate. If the candidate ID
            is blank, we require a unique full name, state, office and district match in the FEC candidate file.
            A committee can appear on multiple company pages. Don’t add their totals together.
            These broader records stay separate from the site’s tracked AI super PAC totals.
          </p>
          <p>
            We rank sitting members by contributions to their campaigns from affiliated PACs and tracked executives
            who reported the company as their employer. We match House and Senate candidate IDs to the same member
            and exclude PAC memo entries. Separately, we group{" "}
            <a className="text-primary" href="https://www.fec.gov/campaign-finance-data/contributions-individuals-file-description/">itemized individual gifts</a>{" "}
            by the employer listed on the filing. We count signed amounts on the recipient side only, using{" "}
            <a className="text-primary" href="https://www.fec.gov/campaign-finance-data/candidate-committee-linkage-file-description/">FEC committee links</a>{" "}
            to identify authorized campaign committees. Missing employer names, unmatched spellings and unitemized gifts
            limit coverage. These records don’t establish company direction or influence over a member.
          </p>
          <p>
            A committee&apos;s summary total and the sum of its itemized records can differ. When they do, the
            committee page shows both. We cross-check Public First Action receipts with FEC Schedule A and identify transfers by the
            separate Public First super PAC using committee ID C00930503. Itemized receipts can include in-kind
            support. A gift reported to the FEC is not evidence of a position on any bill.
          </p>
        </CardContent>
      </Card>

      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle>Bills, votes and text</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-6 text-muted-foreground">
          <p>
            Bills come from GovInfo bill status and text for the {congressLabel}. The main series includes a bill when its title
            names artificial intelligence or a close term, or when the Library of Congress tagged it and its title or
            summary discusses AI. Separately labeled provisions and larger legislative vehicles can appear in search.
            A vote on an entire package does not establish a vote on its AI provisions.
            We check selected rolls against the House Clerk and Senate, and match members to congressional rosters.
            A filing that predates introduction cannot establish a link to a later measure by number alone.
          </p>
          <p>
            Text migration compares eight-word sequences. A passage that appears in more than six bills is treated as
            common drafting language and ignored. Companion bills are listed separately. Shared text shows overlap.
            Dates can establish sequence. Neither establishes the author or direction of influence.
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
            measures lobbying activity that discusses AI. It cannot isolate an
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

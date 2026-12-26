import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { CompanyLogo } from "@/components/company-logo";
import { FilingSearch } from "@/components/filing-search";
import { TrendBars } from "@/components/trend-bars";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  formatCompactMoney,
  formatMoney,
  formatSignedPct,
  orgTypeLabel,
} from "@/lib/format";
import {
  categoryNameMap,
  companyBySlug,
  filingsForCompany,
  periodLabel,
  snapshot,
} from "@/lib/snapshot";

export default function CompanyPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-[1240px] px-4 py-8 text-sm text-muted-foreground sm:px-6">
          Loading company profile…
        </main>
      }
    >
      <CompanyContent params={params} />
    </Suspense>
  );
}

async function CompanyContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const company = companyBySlug(slug);
  if (!company) notFound();

  const filings = filingsForCompany(company.slug);
  const latestLabel = periodLabel(snapshot.latestPeriodId);
  const periodLabels = Object.fromEntries(
    snapshot.periods.map((period) => [period.id, period.label]),
  );

  const trendValues = snapshot.periods.map((period) => ({
    periodId: period.id,
    label: period.label,
    amount: company.byPeriod[period.id]?.amount ?? 0,
  }));

  const qoqText = formatSignedPct(company.qoqPct);
  const yoyText = formatSignedPct(company.yoyPct);
  const growth7qText = formatSignedPct(company.periodGrowthPct);

  return (
    <main className="mx-auto flex w-full max-w-[1240px] flex-col gap-6 px-4 py-8 sm:px-6">
      <div className="space-y-2">
        <Link
          href="/companies"
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          ← Back to companies
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <CompanyLogo slug={company.slug} name={company.name} size="lg" />
          <h1 className="font-heading text-4xl leading-[0.95] font-extrabold sm:text-5xl">{company.name}</h1>
          <Badge variant="outline">{orgTypeLabel(company.orgType)}</Badge>
          {company.lobbiedHouse ? <Badge variant="secondary">Lobbied House</Badge> : null}
          {company.lobbiedSenate ? <Badge variant="secondary">Lobbied Senate</Badge> : null}
        </div>
        {company.description ? (
          <p className="max-w-3xl text-muted-foreground">{company.description}</p>
        ) : null}
      </div>

      {/* KPI cards */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader>
            <CardDescription>{latestLabel} spend</CardDescription>
            <CardTitle className="text-3xl tabular-nums">
              {formatMoney(company.latestAmount)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {qoqText ? `${qoqText} vs prior quarter` : "No prior-quarter baseline"}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardDescription>Trailing 4 quarters</CardDescription>
            <CardTitle className="text-3xl tabular-nums">
              {formatCompactMoney(company.trailing4Amount)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {yoyText ? `${yoyText} YoY (${latestLabel} vs 2025 Q3)` : "No YoY baseline"}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardDescription>7-quarter total</CardDescription>
            <CardTitle className="text-3xl tabular-nums">
              {formatCompactMoney(company.allPeriodAmount)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {growth7qText
              ? `${growth7qText} since 2025 Q1`
              : `Active in ${company.activeQuarters} of ${snapshot.periods.length} quarters`}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardDescription>Lobbying footprint</CardDescription>
            <CardTitle className="text-3xl tabular-nums">{company.filingCount}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Matched filings · {company.outsideFirmCount} outside{" "}
            {company.outsideFirmCount === 1 ? "firm" : "firms"} retained
          </CardContent>
        </Card>
      </section>

      {/* Quarterly spend chart */}
      <Card>
        <CardHeader>
          <CardTitle>Quarterly lobbying spend</CardTitle>
          <CardDescription>
            Reconciled parent-organization spend per quarter. When the organization files its own
            in-house expense report, outside-firm income is not added on top.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TrendBars
            values={trendValues}
            selectedPeriodId={snapshot.latestPeriodId}
            showValues
          />
        </CardContent>
      </Card>

      {/* Categories & Agencies */}
      <section className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Technology categories lobbied</CardTitle>
            <CardDescription>
              Categories matched in this organization&apos;s specific-issue disclosures.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {company.categories.map((catId) => (
              <Link key={catId} href={`/categories/${catId}`}>
                <Badge variant="secondary" className="px-3 py-1 text-xs hover:bg-muted">
                  {categoryNameMap[catId] ?? catId}
                </Badge>
              </Link>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Chambers &amp; federal agencies contacted</CardTitle>
            <CardDescription>
              Government entities reported on matched LD-2 lobbying activities.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {company.lobbiedHouse ? (
              <Badge variant="default">U.S. House of Representatives</Badge>
            ) : null}
            {company.lobbiedSenate ? <Badge variant="default">U.S. Senate</Badge> : null}
            {company.topAgencies.map((agency) => (
              <Badge key={agency} variant="outline">
                {agency}
              </Badge>
            ))}
            {!company.lobbiedHouse &&
            !company.lobbiedSenate &&
            company.topAgencies.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No government entities were listed on these filings.
              </p>
            ) : null}
          </CardContent>
        </Card>
      </section>

      {/* Outside lobbying firms retained */}
      {company.firms.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Outside lobbying firms retained</CardTitle>
            <CardDescription>
              Reported income across matched quarters (2025 Q1 – {latestLabel}). Where{" "}
              {company.name} self-files total lobbying expenses, these firm contracts are
              already included inside its quarterly expense total.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Lobbying firm (registrant)</TableHead>
                  <TableHead className="text-right">Reported income</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Filings</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {company.firms.map((firm) => (
                  <TableRow key={firm.name}>
                    <TableCell className="whitespace-normal font-medium">{firm.name}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMoney(firm.amount)}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">
                      {firm.filingCount}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : null}

      {/* Filings */}
      <Card>
        <CardHeader>
          <CardTitle>Matched filings ({filings.length})</CardTitle>
          <CardDescription>
            Every matched disclosure consolidated under {company.name}.
            {company.aliases.length > 1
              ? ` Includes LDA client names: ${company.aliases.slice(0, 4).join("; ")}${company.aliases.length > 4 ? "…" : ""}.`
              : ""}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FilingSearch
            filings={filings}
            categoryNames={categoryNameMap}
            emptyLabel="No filings found for this organization."
            hideCompanyLink
            periodLabels={periodLabels}
          />
        </CardContent>
      </Card>
    </main>
  );
}

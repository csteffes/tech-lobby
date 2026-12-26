import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { CompanyLogo } from "@/components/company-logo";
import { FilingSearch } from "@/components/filing-search";
import { FollowButton } from "@/components/follow-button";
import { OrgLink } from "@/components/org-link";
import { Quote, Sources } from "@/components/sources";
import { Pill } from "@/components/ui-bits";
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
  companyBySlug,
  filingsForCompany,
  periodLabel,
  snapshot,
} from "@/lib/snapshot";
import { evidence, issueName, kindLabel, outcomeLabel, positionsFor, relationshipsFor, stanceLabel } from "@/lib/evidence";
import { firmHref } from "@/lib/firms";
import { executives, fec } from "@/lib/fec";
import { bills as allBills } from "@/lib/congress";

export default function CompanyPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="page-shell text-sm text-muted-foreground">
          Loading company profile…
        </main>
      }
    >
      <CompanyContent params={params} />
    </Suspense>
  );
}

function CompanyEvidence({ slug, name, bills }: { slug: string; name: string; bills: string[] }) {
  const positions = positionsFor(slug);
  const objectives = evidence.objectives.filter((o) => o.entity === slug);
  const links = relationshipsFor(slug);
  const pac = fec.companyPacSummaries.find((p) => p.entity === slug);
  const pacGifts = fec.companyPacGifts.filter((g) => g.entity === slug);
  const employees = fec.employeeGifts[slug];
  const executives = fec.executiveGifts.filter((g) => g.person && executivesOf(slug).has(g.person));
  if (!positions.length && !objectives.length && !links.length && !pac && !employees && !bills.length) return null;

  return (
    <>
      {positions.length ? (
        <Card>
          <CardHeader>
            <CardTitle>Documented positions</CardTitle>
            <CardDescription>Statements by {name} itself. Membership in a trade group is not treated as a position.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {positions.map((p, i) => (
              <div key={i} className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Pill tone={p.stance === "support" ? "good" : p.stance === "oppose" ? "bad" : "info"}>{stanceLabel(p.stance)}</Pill>
                  <span className="text-sm font-medium">{issueName(p.issue)}</span>
                  <span className="text-xs text-muted-foreground">{p.date}</span>
                </div>
                <p className="text-sm leading-6">{p.summary}</p>
                <Quote text={p.quote} speaker={p.speaker} />
                <Sources sources={p.sources} />
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {objectives.length ? (
        <Card>
          <CardHeader>
            <CardTitle>Policy requests</CardTitle>
            <CardDescription>Specific changes asked for, and what the record shows afterward.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {objectives.map((o) => (
              <p key={o.id} className="text-sm">
                <Link href={`/objectives/${o.id}`} className="font-medium underline-offset-2 hover:underline">
                  {o.request}
                </Link>{" "}
                <span className="text-muted-foreground">
                  {o.vehicle} · {outcomeLabel(o.textOutcome)}
                </span>
              </p>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {bills.length ? (
        <Card>
          <CardHeader>
            <CardTitle>Bills named in its filings</CardTitle>
            <CardDescription>Naming a bill shows it was lobbied on. It does not show support or opposition.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {bills.map((b) => (
              <Link key={b} href={`/bills/${b}`} className="rounded-md border px-2 py-1 text-xs hover:border-foreground/40">
                {allBills.find((bill) => bill.slug === b)?.label ?? b}
              </Link>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {pac || employees || executives.length ? (
        <Card>
          <CardHeader>
            <CardTitle>Campaign money, kept separate from lobbying</CardTitle>
            <CardDescription>
              PAC gifts, employee contributions and executive contributions are different kinds of money. None of them is a lobbying expenditure.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {pac ? (
              <p>
                <a href={pac.url} className="font-medium underline-offset-2 hover:underline" target="_blank" rel="noreferrer">
                  {pac.name}
                </a>{" "}
                raised {formatMoney(pac.receipts ?? 0)} and gave {formatMoney(pacGifts.reduce((s, g) => s + g.amount, 0))} to federal candidates in itemized gifts this cycle.
              </p>
            ) : null}
            {employees ? (
              <p>
                Itemized contributions from people who reported {name} as their employer: {formatMoney(employees.amount)} across {employees.count} contributions
                {employees.namedExecutives ? `, of which ${formatMoney(employees.namedExecutives)} came from named executives` : ""}.
              </p>
            ) : null}
            {executives.slice(0, 8).map((g, i) => (
              <p key={i} className="text-muted-foreground">
                {g.person}: {formatMoney(g.amount)} to {g.committeeName} on {g.date}.{" "}
                <a href={g.sourceUrl} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">
                  FEC record
                </a>
              </p>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {links.length ? (
        <Card>
          <CardHeader>
            <CardTitle>Relationships</CardTitle>
            <CardDescription>
              <Link href="/network" className="underline-offset-2 hover:underline">
                Explore the network
              </Link>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {links.map((r, i) => {
              const other = r.from === slug ? r.to : r.from;
              return (
                <p key={i} className="text-sm">
                  <span className="text-muted-foreground">{kindLabel(r.kind)}</span> <OrgLink slug={other} className="font-medium underline-offset-2 hover:underline" />
                  {r.amount != null ? ` · ${formatMoney(r.amount)}` : ""}
                  <span className="block text-muted-foreground">{r.summary}</span>
                </p>
              );
            })}
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}

function executivesOf(slug: string): Set<string> {
  return new Set(executives.filter((e) => e.org === slug).map((e) => e.slug));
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
    <main className="page-shell gap-6">
      <div className="space-y-2">
        <Link
          href="/companies"
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          ← Back to companies
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <CompanyLogo slug={company.slug} name={company.name} size="lg" />
          <h1 className="font-heading text-[2.15rem] leading-[0.95] font-extrabold sm:text-5xl">{company.name}</h1>
          <Badge variant="outline">{orgTypeLabel(company.orgType)}</Badge>
          {company.lobbiedHouse ? <Badge variant="secondary">Lobbied House</Badge> : null}
          {company.lobbiedSenate ? <Badge variant="secondary">Lobbied Senate</Badge> : null}
          <FollowButton kind="org" slug={company.slug} name={company.name} />
        </div>
        {company.description ? (
          <p className="max-w-3xl text-muted-foreground">{company.description}</p>
        ) : null}
      </div>

      {/* KPI cards */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <Card>
          <CardHeader>
            <CardDescription>{latestLabel} lobbying total, all issues</CardDescription>
            <CardTitle className="text-2xl tabular-nums sm:text-3xl">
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
            <CardTitle className="text-2xl tabular-nums sm:text-3xl">
              {formatCompactMoney(company.trailing4Amount)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {yoyText ? `${yoyText} YoY` : "No YoY baseline"}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardDescription>7-quarter total</CardDescription>
            <CardTitle className="text-2xl tabular-nums sm:text-3xl">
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
            <CardTitle className="text-2xl tabular-nums sm:text-3xl">{company.filingCount}</CardTitle>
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
          <CardTitle>Quarterly lobbying total, all issues</CardTitle>
          <CardDescription>
            The organization&apos;s total lobbying spending on every issue, counted in quarters when its filings
            discuss AI. When the organization files its own in-house expense report, outside-firm income is not added on top.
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

      <Card>
        <CardHeader>
          <CardTitle>Chambers &amp; federal agencies contacted</CardTitle>
          <CardDescription>
            Government entities reported on LD-2 lobbying activities that discuss AI.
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

      {/* Outside lobbying firms retained */}
      {company.firms.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Outside lobbying firms retained</CardTitle>
            <CardDescription>
              Reported income on filings that discuss AI, across (2025 Q1 – {latestLabel}). Where{" "}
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
                    <TableCell className="whitespace-normal font-medium">
                      <Link href={firmHref(firm.name)} className="underline-offset-2 hover:underline">
                        {firm.name}
                      </Link>
                    </TableCell>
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

      <CompanyEvidence slug={company.slug} name={company.name} bills={company.bills ?? []} />

      {/* Filings */}
      <Card>
        <CardHeader>
          <CardTitle>AI filings ({filings.length})</CardTitle>
          <CardDescription>
            Every AI-matched disclosure consolidated under {company.name}.
            {company.aliases.length > 1
              ? ` Includes LDA client names: ${company.aliases.slice(0, 4).join("; ")}${company.aliases.length > 4 ? "…" : ""}.`
              : ""}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FilingSearch
            filings={filings}
            emptyLabel="No AI filings found for this organization."
            hideCompanyLink
            periodLabels={periodLabels}
          />
        </CardContent>
      </Card>
    </main>
  );
}

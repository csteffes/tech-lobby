import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { CompanyLogo } from "@/components/company-logo";
import { FilingSearch } from "@/components/filing-search";
import { FollowButton } from "@/components/follow-button";
import { OrgLink } from "@/components/org-link";
import { Quote, Sources } from "@/components/sources";
import { Delta } from "@/components/delta";
import { LoadingState } from "@/components/loading-state";
import { Pill, Stat } from "@/components/ui-bits";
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
import { companyGrowthPct } from "@/lib/comparability";
import { CompanyProfileTabs } from "@/components/company-profile-tabs";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const company = companyBySlug(slug);
  return {
    title: company ? `${company.name} · Lobbied` : "Organization · Lobbied",
  };
}

export default function CompanyPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={<LoadingState label="Loading company profile…" />}
    >
      <CompanyContent params={params} />
    </Suspense>
  );
}

function PositionsPanel({ slug, name }: { slug: string; name: string }) {
  const positions = positionsFor(slug);
  const objectives = evidence.objectives.filter((o) => o.entity === slug);
  if (!positions.length && !objectives.length) {
    return <p className="text-sm text-muted-foreground">No documented positions or policy requests for {name}.</p>;
  }
  return (
    <div className="space-y-4">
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
            <CardDescription>Specific changes asked for, and what the record shows afterward. Adoption in text is not proof of influence.</CardDescription>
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
    </div>
  );
}

function BillsPanel({ bills }: { bills: string[] }) {
  if (!bills.length) return <p className="text-sm text-muted-foreground">No bills are named in this organization&apos;s filings.</p>;
  return (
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
  );
}

function MoneyPanel({ slug, name }: { slug: string; name: string }) {
  const pac = fec.companyPacSummaries.find((p) => p.entity === slug);
  const pacGifts = fec.companyPacGifts.filter((g) => g.entity === slug);
  const employees = fec.employeeGifts[slug];
  const executives = fec.executiveGifts.filter((g) => g.person && executivesOf(slug).has(g.person));
  if (!pac && !employees && !executives.length) {
    return <p className="text-sm text-muted-foreground">No campaign-money records are attached to this profile. Campaign money stays separate from lobbying totals.</p>;
  }
  return (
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
  );
}

function RelationshipsPanel({ slug }: { slug: string }) {
  const links = relationshipsFor(slug);
  if (!links.length) return <p className="text-sm text-muted-foreground">No documented relationships for this organization.</p>;
  return (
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
  const firstPeriodId = snapshot.periods[0]?.id ?? "";
  const priorId = snapshot.periods[snapshot.periods.findIndex((period) => period.id === snapshot.latestPeriodId) - 1]?.id;
  const yoyId = snapshot.periods[snapshot.periods.findIndex((period) => period.id === snapshot.latestPeriodId) - 4]?.id;
  const qoqPct = companyGrowthPct(company, priorId, snapshot.latestPeriodId);
  const yoyPct = companyGrowthPct(company, yoyId, snapshot.latestPeriodId);
  const sinceStartPct = companyGrowthPct(company, firstPeriodId, snapshot.latestPeriodId);
  const positions = positionsFor(company.slug);
  const objectives = evidence.objectives.filter((o) => o.entity === company.slug);
  const recentFilings = [...filings].sort((a, b) => (b.posted ?? "").localeCompare(a.posted ?? "")).slice(0, 3);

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
          <h1 className="font-heading text-[2rem] leading-[1.02] font-extrabold sm:text-[2.75rem]">{company.name}</h1>
          <Badge variant="outline">{orgTypeLabel(company.orgType)}</Badge>
          {company.lobbiedHouse ? <Badge variant="secondary">Lobbied House</Badge> : null}
          {company.lobbiedSenate ? <Badge variant="secondary">Lobbied Senate</Badge> : null}
          <FollowButton kind="org" slug={company.slug} name={company.name} />
        </div>
        {company.description ? (
          <p className="max-w-3xl text-muted-foreground">{company.description}</p>
        ) : null}
      </div>

      <CompanyProfileTabs
        overview={
          <div className="space-y-6">
            <section className="grid grid-cols-2 gap-6 lg:grid-cols-4">
              <Stat
                label={`${latestLabel} lobbying total, all issues`}
                value={formatMoney(company.latestAmount)}
                note={qoqPct != null ? <><Delta pct={qoqPct} /> vs prior quarter</> : "Not comparable"}
              />
              <Stat
                label="Trailing 4 quarters"
                value={formatCompactMoney(company.trailing4Amount)}
                note={yoyPct != null ? <><Delta pct={yoyPct} /> YoY</> : "No YoY baseline"}
              />
              <Stat
                label="7-quarter total"
                value={formatCompactMoney(company.allPeriodAmount)}
                note={
                  sinceStartPct != null
                    ? <><Delta pct={sinceStartPct} /> since 2025 Q1</>
                    : "Not comparable"
                }
              />
              <Stat
                label="Lobbying footprint"
                value={company.filingCount}
                note={`Matched filings · ${company.outsideFirmCount} outside ${company.outsideFirmCount === 1 ? "firm" : "firms"} retained`}
              />
            </section>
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
                  Chamber contact comes from LD-2 government entities. It is not contact with a named lawmaker.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {company.lobbiedHouse ? <Badge variant="default">U.S. House of Representatives</Badge> : null}
                {company.lobbiedSenate ? <Badge variant="default">U.S. Senate</Badge> : null}
                {company.topAgencies.map((agency) => (
                  <Badge key={agency} variant="outline">{agency}</Badge>
                ))}
              </CardContent>
            </Card>
            {positions.length ? (
              <Card>
                <CardHeader>
                  <CardTitle>Recent documented positions</CardTitle>
                  <CardDescription>{positions.length} positions. <Link href={`/companies/${company.slug}?tab=positions`} className="underline-offset-2 hover:underline">Open Positions</Link></CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  {positions.slice(0, 3).map((p, i) => (
                    <p key={i} className="text-sm">{issueName(p.issue)} · {p.date} · {stanceLabel(p.stance)}</p>
                  ))}
                </CardContent>
              </Card>
            ) : null}
            {objectives.length ? (
              <Card>
                <CardHeader>
                  <CardTitle>Recent policy requests</CardTitle>
                  <CardDescription>{objectives.length} requests. Outcomes are documented text results, not proof of influence.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  {objectives.slice(0, 3).map((o) => (
                    <p key={o.id} className="text-sm">
                      <Link href={`/objectives/${o.id}`} className="underline-offset-2 hover:underline">{o.request}</Link>
                      {" · "}
                      {outcomeLabel(o.textOutcome)}
                    </p>
                  ))}
                </CardContent>
              </Card>
            ) : null}
            {company.firms.length ? (
              <Card>
                <CardHeader>
                  <CardTitle>Outside lobbying firms retained</CardTitle>
                  <CardDescription>
                    Showing {Math.min(3, company.firms.length)} of {company.firms.length}.{" "}
                    <Link href={`/companies/${company.slug}?tab=relationships`} className="underline-offset-2 hover:underline">Full list</Link>
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Lobbying firm (registrant)</TableHead>
                        <TableHead className="text-right">Reported income</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {company.firms.slice(0, 3).map((firm) => (
                        <TableRow key={firm.name}>
                          <TableCell>
                            <Link href={firmHref(firm.name)} className="underline-offset-2 hover:underline">{firm.name}</Link>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{formatMoney(firm.amount)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            ) : null}
            <Card>
              <CardHeader>
                <CardTitle>Recent filings</CardTitle>
                <CardDescription>
                  {filings.length} matched filings.{" "}
                  <Link href={`/companies/${company.slug}?tab=filings`} className="underline-offset-2 hover:underline">Open full history</Link>
                </CardDescription>
              </CardHeader>
              <CardContent>
                <FilingSearch filings={recentFilings} emptyLabel="No AI filings found for this organization." hideCompanyLink periodLabels={periodLabels} />
              </CardContent>
            </Card>
          </div>
        }
        positions={<PositionsPanel slug={company.slug} name={company.name} />}
        bills={<BillsPanel bills={company.bills ?? []} />}
        relationships={
          <div className="space-y-4">
            <RelationshipsPanel slug={company.slug} />
            {company.firms.length ? (
              <Card>
                <CardHeader>
                  <CardTitle>Outside lobbying firms retained</CardTitle>
                  <CardDescription>
                    Reported income on filings that discuss AI, across (2025 Q1 – {latestLabel}). Where {company.name} self-files total lobbying expenses, these firm contracts are already included inside its quarterly expense total.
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
                          <TableCell>
                            <Link href={firmHref(firm.name)} className="underline-offset-2 hover:underline">{firm.name}</Link>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{formatMoney(firm.amount)}</TableCell>
                          <TableCell className="hidden text-right tabular-nums sm:table-cell">{firm.filingCount}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            ) : null}
          </div>
        }
        money={<MoneyPanel slug={company.slug} name={company.name} />}
        filings={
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
        }
      />
    </main>
  );
}

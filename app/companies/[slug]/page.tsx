import { correction, RetiredProfile } from "@/components/retired-profile";
import { congressLabel } from "@/lib/congress";
import { formatDateShort } from "@/lib/format";
import Link from "next/link";
import { CompanyGifts, Supplement } from "@/components/nonprofit-links";
import { nonprofitBySlug, nonprofitHref } from "@/lib/nonprofits";
import { giftsForCompany } from "@/lib/nonprofit-gifts";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { shareCard, shareMetadata } from "@/lib/share-card";
import { BillFilings } from "@/components/bill-filings";
import { BillTieMark } from "@/components/bill-ties";
import { CompanyLogo } from "@/components/company-logo";
import { CompanyProfileTabs, type CompanyTabId } from "@/components/company-profile-tabs";
import { FilingSearch } from "@/components/filing-search";
import { FilterSelect } from "@/components/filter-select";
import { FollowButton } from "@/components/follow-button";
import { LoadingState } from "@/components/loading-state";
import { LobbyingMapLink } from "@/components/lobbying-map-preview";
import { OrgLink } from "@/components/org-link";
import { RequestResult, RequestRow } from "@/components/request-result";
import { Quote, Sources } from "@/components/sources";
import { SourceLink } from "@/components/ui-bits";
import { TrendBars } from "@/components/trend-bars";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { datedByQuarter, profileCampaignTies, profileHistory, profilePolicy } from "@/lib/company-profile";
import { billOnlyFirms, companyBillTies } from "@/lib/company-bill-ties";
import { billBySlug } from "@/lib/congress";
import { directoryPeriods } from "@/lib/directory";
import { isOrganization, issueName, kindLabel, latestPolicySource, relationshipsFor, stanceLabel } from "@/lib/evidence";
import { networkKey } from "@/lib/financial-network";
import { executiveGiftGroups, fec } from "@/lib/fec";
import { billsByFilingGroup } from "@/lib/filing-bills";
import { firmHref } from "@/lib/firms";
import { formatMoney, formatSignedPct, orgTypeLabel } from "@/lib/format";
import { withQuery } from "@/lib/query";
import { companyBySlug, periodLabel, snapshot, type CompanyProfile } from "@/lib/snapshot";
import { CongressTies } from "./congress-ties";
import { BillConnections } from "./bill-connections";
import { cycle } from "@/app/people/campaign-ties";

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
type Policy = ReturnType<typeof profilePolicy>;
type History = ReturnType<typeof profileHistory>;

export function generateStaticParams() {
  return [...snapshot.companies.map(({ slug }) => ({ slug })), ...Array.from(billOnlyFirms.keys(), slug => ({ slug }))];
}

export async function generateMetadata({ params }: PageProps) {
  const { slug } = await params;
  const name = billOnlyFirms.get(slug);
  if (name) return {
    title: `${name} · Bill connections · Lobbied`,
    description: `Explore documented connections between ${name} and bills in the ${congressLabel}, with links to the original records.`,
  };
  const card = shareCard("companies", slug);
  const archived = correction("companies", slug);
  if (!card && archived) return { title: archived.name + " · Filing correction · Lobbied" };
  if (!card) notFound();
  return shareMetadata(card);
}

export default function CompanyPage(props: PageProps) {
  return (
    <Suspense fallback={<LoadingState label="Loading company profile…" />}>
      <CompanyContent {...props} />
    </Suspense>
  );
}

function PositionsPanel({ policy, filters }: { policy: Policy; filters: History["filters"] }) {
  const { positions, requests } = policy;
  if (!positions.length && !requests.length) {
    return <p className="text-sm text-muted-foreground">We have no documented requests or positions for this organization in this period.</p>;
  }
  return (
    <div className="space-y-8">
      {requests.length ? (
        <section>
          <h2 className="font-heading text-xl font-semibold">Policy requests ({requests.length})</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            Each request appears with its latest known result. A text match alone cannot establish influence.
          </p>
          <ul className="mt-4 divide-y border-y">
            {requests.map((o) => <RequestRow key={o.id} request={o} filters={filters} />)}
          </ul>
        </section>
      ) : null}
      {positions.length ? (
        <section>
          <h2 className="font-heading text-xl font-semibold">Documented positions ({positions.length})</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">Statements from the organization itself. We exclude positions inferred from group memberships.</p>
          <ul className="mt-4 divide-y border-y">
            {positions.map((p, i) => (
              <li key={i} className="space-y-2 py-4 text-sm">
                <p className="font-medium">{issueName(p.issue)} · {stanceLabel(p.stance)} <span className="font-normal text-muted-foreground">· {formatDateShort(p.date)}</span></p>
                <p className="max-w-3xl leading-6">{p.summary}</p>
                <Quote text={p.quote} speaker={p.speaker} />
                <Sources sources={p.sources} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function BillOverview({ slug, href }: { slug: string; href: string }) {
  const rows = companyBillTies(slug);
  return (
    <section className="border-t pt-4 text-sm" aria-labelledby="bill-overview">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="bill-overview" className="home-heading">Bill connections</h2>
        {rows.length > 0 && <Link href={href} className="home-link">
          {rows.length === 1 ? "View connection and sources" : `View all ${rows.length} connections`} →
        </Link>}
      </div>
      {!rows.length ? <p className="mt-1 text-muted-foreground">
        We found no bill connections in the {congressLabel} records reviewed.
      </p> : <>
        <p className="mt-1 text-xs text-muted-foreground">{congressLabel} · Bills and resolutions across all reporting periods</p>
        <dl className="mt-4 grid gap-3 sm:grid-cols-3 sm:gap-6">
          {[
            ["Bill activity", "Lobbying report or public endorsement"],
            ["Via a nonprofit", "Nonprofit activity with no direct firm activity on record"],
            ["Lawmaker only", "Financial records involving a sponsor or co-lead"],
          ].map(([label, note], group) => (
            <div key={label} className="grid grid-cols-[auto_1fr] items-center gap-x-3 sm:not-first:border-l sm:not-first:pl-5">
              <dt className="col-start-2 font-semibold">{label}</dt>
              <dd className="col-start-1 row-span-2 row-start-1 min-w-10 font-heading text-2xl font-bold tabular-nums sm:min-w-0">{rows.filter(row => row.group === group).length}</dd>
              <dd className="col-start-2 text-xs leading-5 text-muted-foreground">{note}</dd>
            </div>
          ))}
        </dl>
      </>}
    </section>
  );
}

function BillsPanel({ history, company, showFilings }: { history: History; company: CompanyProfile; showFilings: boolean }) {
  const bills = [...billsByFilingGroup(history.filings)].sort((a, b) => b[1].length - a[1].length);
  const disclosures = (
    <section>
      <h2 className="font-heading text-xl font-semibold">Bills named in disclosures · {history.label}</h2>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">
        {bills.length ? "In-house and outside firms can name a bill without disclosing a position." : "We found no tracked bill numbers in the matching disclosures."}
      </p>
      <ul className="mt-4 divide-y border-t">
        {bills.map(([slug, filings]) => {
          const bill = billBySlug(slug);
          return (
            <li key={slug} className="space-y-1 py-3">
              <Link href={withQuery(`/bills/${slug}`, { ...history.filters, client: filings[0].companySlug })} className="text-sm font-medium underline-offset-2 hover:underline">
                {bill ? `${bill.label} · ${bill.title}` : slug}
              </Link>
              <BillFilings filings={filings} />
            </li>
          );
        })}
      </ul>
    </section>
  );
  if (company.orgType === "tech-association" || company.orgType === "nonprofit") return disclosures;
  return (
    <div className="space-y-5">
      <details open={showFilings} className="rounded-md border px-3 text-sm">
        <summary className="cursor-pointer py-3 font-medium">
          {bills.length} {bills.length === 1 ? "measure" : "measures"} named in selected filings · {history.label}
        </summary>
        <div className="border-t py-3">{disclosures}</div>
      </details>
      <BillConnections congressLabel={congressLabel} key={company.slug} slug={company.slug} rows={companyBillTies(company.slug)} filters={history.filters} />
    </div>
  );
}

const personalContributions = executiveGiftGroups();

function MoneyPanel({ company }: { company: CompanyProfile }) {
  const { slug, name } = company;
  const pac = fec.companyPacSummaries.find((p) => isOrganization(p.entity, slug));
  const employees = Object.entries(fec.employeeGifts).find(([key]) => isOrganization(key, slug))?.[1];
  const gifts = personalContributions.filter(person => isOrganization(person.org, slug))
    .flatMap(person => person.gifts.map(gift => ({ ...gift, donor: person.name })))
    .sort((a, b) => b.amount - a.amount);
  if (!pac && !employees && !gifts.length) {
    if (company.orgType === "tech-company") return null;
    return <p className="text-sm text-muted-foreground">No campaign-money records are attached to this profile. Campaign money stays separate from lobbying totals.</p>;
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Campaign money · {cycle} election cycle</CardTitle>
        <CardDescription>
          These federal contributions cover the election cycle separately from quarterly lobbying totals.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {pac ? (
          <p>
            <a href={pac.url} className="font-medium underline-offset-2 hover:underline" target="_blank" rel="noreferrer">
              {pac.name}
            </a>{" "}
            {pac.receipts == null ? "has no reported receipts total here" : `raised ${formatMoney(pac.receipts)}`} this cycle.
            {pac.candidateNet != null
              ? ` Net itemized contributions to House and Senate candidates totaled ${formatMoney(pac.candidateNet)}, including negative adjustments.`
              : " We found no matching itemized PAC gifts to House or Senate candidates."}
          </p>
        ) : null}
        {employees ? (
          <p>
            Itemized contributions from people who reported {name} as their employer: {formatMoney(employees.amount)} across {employees.count} contributions
            {employees.namedExecutives ? `, of which ${formatMoney(employees.namedExecutives)} came from named executives` : ""}.
          </p>
        ) : null}
        {gifts.slice(0, 8).map((g, i) => (
          <p key={i} className="text-muted-foreground">
            {g.donor} · {formatMoney(g.amount)} {g.amount < 0 ? "adjustment for" : "to"} {g.committeeName} on {formatDateShort(g.date)}.{" "}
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
  if (!links.length && (giftsForCompany(slug).length || nonprofitBySlug(slug))) return null;
  if (!links.length) return <p className="text-sm text-muted-foreground">No documented relationships for this organization.</p>;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Relationships</CardTitle>
        <CardDescription>
          <Link href="/network#network" className="underline-offset-2 hover:underline">
            Explore the network
          </Link>
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {links.map((r, i) => {
          const other = isOrganization(r.from, slug) ? r.to : r.from;
          return (
            <div key={i} className="space-y-1 text-sm">
              <span className="text-muted-foreground">{kindLabel(r.kind)}</span> <OrgLink slug={other} className="font-medium underline-offset-2 hover:underline" />
              {r.amount != null ? ` · ${formatMoney(r.amount)}` : ""}
              {r.date ? <span className="text-xs text-muted-foreground"> · {formatDateShort(r.date)}{r.endDate ? ` – ${formatDateShort(r.endDate)}` : ""}</span> : null}
              <p className="text-muted-foreground">{r.summary}</p>
              <Sources sources={r.sources} />
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

function ProfileOverview({ company, campaign, history, policy, href }: {
  company: CompanyProfile;
  campaign: ReturnType<typeof profileCampaignTies>;
  history: History;
  policy: Policy;
  href: (tab: CompanyTabId, options?: Record<string, string>) => string;
}) {
  const { filters, amount, label, filings, firms, contacts, amounts, qoq, yoy, growth } = history;
  const chartAmounts = filters.window === "trailing4" ? amounts.slice(-4) : amounts;
  const request = policy.requests[0];
  const position = policy.positions[0];
  const recordDate = request && latestPolicySource(request)?.date;
  const laterEvidence = [request?.date, recordDate].some((date) => date && !datedByQuarter(date, filters.period));
  const requestUrl = request && withQuery(`/objectives/${request.id}`, filters);
  const sectionTitle = "font-heading text-lg font-semibold tracking-tight";
  const policyLink = (
    <Link href={href("positions")} scroll={false} className="text-xs font-medium text-primary hover:underline">
      {request ? "All requests and positions →" : "All positions →"}
    </Link>
  );
  return (
    <div className="space-y-7">
      <section className="grid gap-5 text-sm leading-6 lg:grid-cols-[1fr_1.45fr_1fr] lg:gap-8">
        <div className="space-y-2">
          <h2 className={sectionTitle}>How much</h2>
          <p className="text-xs text-muted-foreground">All contacts · {label}</p>
          {amount != null ? (
            <p className="font-heading text-3xl font-semibold tracking-tight tabular-nums">{formatMoney(amount)}</p>
          ) : (
            <p>{filings.length ? "No exact amount" : "No matching disclosure."}</p>
          )}
          {filters.window === "quarter" && qoq != null ? (
            <p className="text-sm tabular-nums">{formatSignedPct(qoq)} vs {amounts.at(-2)?.label}</p>
          ) : null}
          <p className="max-w-sm text-xs leading-5 text-muted-foreground">
            Total across all issues in quarters with AI disclosures. Outside fees already included in expenses count once.
            {" "}<Link href={withQuery("/method", { period: filters.period, scope: filters.scope })} className="text-primary hover:underline">Method</Link>
          </p>
          <div className="flex flex-wrap gap-x-4 text-xs font-medium text-primary">
            <Link href={href("filings")} scroll={false} className="hover:underline">
              {filings.length} matching {filings.length === 1 ? "filing" : "filings"} →
            </Link>
            {campaign && networkKey(campaign.entity?.slug ?? company.slug) && <a className="hover:underline" href="#congress-ties">Financial network ↓</a>}
          </div>
          {history.allContactCount > filings.length && (
            <p className="text-xs leading-5 text-muted-foreground">
              The contact filter narrows the list. Totals include other filings in qualifying quarters.{" "}
              <Link href={href("filings", { chamber: "any" })} className="text-primary">
                View all {history.allContactCount} filings
              </Link>
            </p>
          )}
        </div>
        {request ? (
          <>
            <div className="space-y-2">
              <h2 className={sectionTitle}>What they wanted</h2>
              <p className="text-xs leading-5 text-muted-foreground">{formatDateShort(request.date)} · {request.vehicle}</p>
              <Link href={requestUrl} className="block font-medium underline-offset-2 hover:underline">
                {request.request}
              </Link>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                {request.sources[0] ? <SourceLink href={request.sources[0].url}>Request source</SourceLink> : null}
                {policyLink}
              </div>
            </div>
            <div className="space-y-2">
              <h2 className={sectionTitle}>What happened</h2>
              {laterEvidence ? <p className="text-xs leading-5 text-muted-foreground">Includes evidence after {periodLabel(filters.period)}.</p> : null}
              <RequestResult request={request} />
              <Link className="text-xs font-medium text-primary hover:underline" href={requestUrl}>Review evidence and sources →</Link>
            </div>
          </>
        ) : (
          <div className="space-y-2 lg:col-span-2">
            <h2 className={sectionTitle}>{position ? "Documented position" : "Policy coverage"}</h2>
            {position ? (
              <>
                <p className="text-xs text-muted-foreground">{formatDateShort(position.date)} · {issueName(position.issue)} · {stanceLabel(position.stance)}</p>
                <p className="max-w-2xl">{position.summary}</p>
                <Sources sources={position.sources} />
                {policyLink}
              </>
            ) : null}
            <p className="max-w-xl text-sm text-muted-foreground">
              We have no documented policy request to match to an outcome{policy.historical ? ` through ${periodLabel(filters.period)}` : ""}.
              {!position ? " A lobbying disclosure alone cannot establish a position." : ""}
            </p>
          </div>
        )}
      </section>
      {(company.orgType === "tech-company" || company.orgType === "venture" || companyBillTies(company.slug).length > 0) &&
        <BillOverview slug={company.slug} href={href("bills")} />}
      {campaign && <CongressTies campaign={campaign} />}
      <section className="grid gap-6 border-t pt-5 md:grid-cols-[2fr_1fr] md:gap-9">
        <div className="min-w-0 space-y-4">
          <h2 className={sectionTitle}>Quarterly lobbying</h2>
          <TrendBars values={chartAmounts} selectedPeriodId={filters.period} showValues />
          {chartAmounts.some((v) => v.amount === null) ? (
            <p className="text-xs text-muted-foreground">A dash means no amount was reported for the selected contacts.</p>
          ) : null}
        </div>
        <div>
          <h2 className={sectionTitle}>Spending history</h2>
          <dl className="mt-2 divide-y text-sm">
            {[
              ...(history.trailing == null ? [] : [["Last 4 quarters", formatMoney(history.trailing)]]),
              [history.historyLabel, history.total == null ? "—" : formatMoney(history.total)],
              ...(yoy == null ? [] : [["Year over year", formatSignedPct(yoy)]]),
              ...(growth == null ? [] : [[`Change since ${amounts[0].label}`, formatSignedPct(growth)]]),
            ].map(([name, value]) => (
              <div key={name} className="flex justify-between gap-3 py-2">
                <dt className="text-muted-foreground">{name}</dt>
                <dd className="font-medium tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          {amounts.length > 1 && (
            <p className="mt-2 text-xs leading-5 text-muted-foreground">Changes require a positive baseline on the same reporting basis.</p>
          )}
        </div>
      </section>
      {contacts.length || firms.length ? (
        <section className="grid gap-6 border-t pt-5 md:grid-cols-[2fr_1fr] md:gap-9">
          {contacts.length ? (
            <div className="space-y-2">
              <h2 className={sectionTitle}>Reported contacts</h2>
              <p className="text-sm leading-6">{contacts.slice(0, 6).join(" · ")}</p>
              {contacts.length > 6 ? <details className="text-sm leading-6"><summary className="cursor-pointer text-primary">{contacts.length - 6} more</summary>{contacts.slice(6).join(" · ")}</details> : null}
              <p className="text-xs text-muted-foreground">Chamber listings alone don’t identify individual lawmakers contacted.</p>
            </div>
          ) : null}
          {firms.length ? (
            <div className="space-y-2">
              <h2 className={sectionTitle}>Outside firms</h2>
              <p className="text-sm">{firms.length} {firms.length === 1 ? "firm" : "firms"} filed on this organization’s behalf in {label}.</p>
              <Link href={href("relationships")} scroll={false} className="text-xs font-medium text-primary hover:underline">View firms and relationships →</Link>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

async function CompanyContent({ params, searchParams }: PageProps) {
  const [{ slug }, raw] = await Promise.all([params, searchParams]);
  const company = companyBySlug(slug);
  if (!company) {
    const name = billOnlyFirms.get(slug);
    if (!name) return <RetiredProfile section="companies" slug={slug} />;
    return (
      <main className="page-shell gap-5 [overflow-wrap:anywhere]">
        <Link href="/bills" className="text-sm text-muted-foreground hover:text-foreground">← All AI bills</Link>
        <div className="space-y-2 border-b pb-5">
          <h1 className="flex items-center gap-3 font-heading text-3xl font-extrabold">
            <BillTieMark slug={slug} name={name} />{name}
          </h1>
          <p className="text-sm text-muted-foreground">This firm appears in the bill records. We have no separate lobbying profile for it.</p>
        </div>
        <BillConnections congressLabel={congressLabel} key={slug} slug={slug} rows={companyBillTies(slug)} />
      </main>
    );
  }
  const query = Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]));
  const history = profileHistory(company, query);
  const { filters, label, filings, firms } = history;
  const policy = profilePolicy(slug, filters.period);
  const campaign = profileCampaignTies(company);
  const path = `/companies/${slug}`;
  const profileUrl = (tab?: string, options?: Record<string, string>) =>
    withQuery(path, { ...filters, tab: tab === "overview" ? undefined : tab, ...options });
  const description = company.description?.trim();
  const redundantDescription = company.orgType === "tech-company" && /^(tech(nology)? company)[.]?$/i.test(description);
  const periodLabels = Object.fromEntries(snapshot.periods.map((p) => [p.id, p.label]));

  return (
    <main className="page-shell gap-5 [overflow-wrap:anywhere]">
      <div className="space-y-3">
        <Link href={withQuery("/companies", filters)} className="text-sm text-muted-foreground hover:text-foreground">← Back to companies</Link>
        <div className="flex flex-wrap items-center gap-3">
          <CompanyLogo slug={slug} name={company.name} size="lg" />
          <h1 className="min-w-0 font-heading text-[2rem] leading-[1.08] font-extrabold sm:text-[2.75rem]">{company.name}</h1>
          <FollowButton kind="org" slug={slug} name={company.name} />
        </div>
        <p className="text-sm text-muted-foreground">
          {nonprofitBySlug(slug) ? "Nonprofit" : orgTypeLabel(company.orgType)}{description && !redundantDescription ? ` · ${description}` : ""}
        </p>
        {nonprofitBySlug(slug) && <Link href={nonprofitHref(slug)} className="home-link">Nonprofit funding and political activity →</Link>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <FilterSelect compact label="Reporting quarter" value={filters.period} options={[...snapshot.periods].reverse().map((p) => ({
          label: p.label, value: p.id, href: profileUrl(query.tab, {
            period: p.id, window: directoryPeriods(p.id, filters.window).length ? filters.window : "quarter",
          }),
        }))} />
        <FilterSelect compact label="Reporting window" value={filters.window} options={[
          { value: "quarter", label: "One quarter" },
          ...(directoryPeriods(filters.period, "trailing4").length ? [{ value: "trailing4", label: "Last 4 quarters" }] : []),
          { value: "all", label: "Since Q1 2025" },
        ].map(({ value, label }) => ({ value, label, href: profileUrl(query.tab, { window: value }) }))} />
        <FilterSelect compact label="Reported contacts" value={filters.chamber} options={[
          { value: "any", label: "All contacts" },
          { value: "congress", label: "Congress" },
          { value: "house", label: "House" },
          { value: "senate", label: "Senate" },
        ].map(({ value, label }) => ({ value, label, href: profileUrl(query.tab, { chamber: value }) }))} />
      </div>
      <Supplement slug={slug} filters={filters} />
      <CompanyProfileTabs
        requested={query.tab}
        href={profileUrl}
        overview={<ProfileOverview company={company} campaign={campaign} history={history} policy={policy} href={profileUrl} />}
        positions={<PositionsPanel policy={policy} filters={filters} />}
        bills={<BillsPanel history={history} company={company} showFilings={query.view === "disclosures"} />}
        relationships={
          <div className="space-y-6">
            <CompanyGifts slug={slug} />
            {firms.length ? (
              <section>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-heading text-xl font-semibold">Outside firms · {label}</h2>
                  <LobbyingMapLink period={filters.period} company={slug} />
                </div>
                <p className="mt-1 text-sm text-muted-foreground">Firm income on disclosures mentioning AI. We exclude these fees from the sum when the client reports total expenses.</p>
                <ul className="mt-3 divide-y border-y">
                  {firms.map((firm) => (
                    <li key={firm.registrantName} className="flex items-center justify-between gap-3 py-3 text-sm">
                      <Link href={firmHref(firm.registrantName, filters)} className="font-medium underline-offset-2 hover:underline">{firm.name}</Link>
                      <span className="shrink-0 text-right tabular-nums">
                        {formatMoney(firm.amount)}
                        <span className="block text-xs text-muted-foreground">{firm.filingCount} {firm.filingCount === 1 ? "filing" : "filings"}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : <LobbyingMapLink period={filters.period} company={slug} />}
            <RelationshipsPanel slug={slug} />
          </div>
        }
        money={
          <div className="space-y-6">
            {campaign && <CongressTies campaign={campaign} />}
            <MoneyPanel company={company} />
          </div>
        }
        filings={
          <Card>
            <CardHeader>
              <CardTitle>Disclosures mentioning AI ({filings.length}) · {label}</CardTitle>
              <CardDescription>
                {company.aliases.length > 1 ? `Includes filings under ${company.aliases.join(", ")}. ` : ""}
                {filters.window !== "all" || filters.chamber !== "any" ? (
                  <Link href={profileUrl("filings", { window: "all", chamber: "any" })} className="text-primary hover:underline">All disclosures through {periodLabel(filters.period)} →</Link>
                ) : null}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <FilingSearch
                key={profileUrl("filings")}
                filings={filings}
                view={{ scope: filters.scope, chamber: filters.chamber }}
                emptyLabel="No matching disclosures."
                hideCompanyLink
                periodLabels={filters.window === "quarter" ? undefined : periodLabels}
              />
            </CardContent>
          </Card>
        }
      />
    </main>
  );
}

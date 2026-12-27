import { registrantLabel } from "@/lib/firms";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { shareCard, shareMetadata } from "@/lib/share-card";
import { CompanyIdentity } from "@/components/company-logo";
import { FollowButton } from "@/components/follow-button";
import { PartyMark } from "@/components/party-mark";
import { EmptyNote, PageHeading, Pill, SourceLink, StagePill, Stat, TextDiff } from "@/components/ui-bits";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  billBySlug,
  bills,
  excludedMeasure,
  formatDay,
  legislatorById,
  migrationsFrom,
  migrationsInto,
  partyLetter,
  versions,
  votesForBill,
} from "@/lib/congress";
import { BillFilings } from "@/components/bill-filings";
import { visibleTies } from "@/lib/bill-tie-preview";
import { billTies, extraNames, tiePreview } from "@/lib/bill-ties";
import { billTimeline } from "@/lib/bill-timeline";
import { billClients, heldFilingsForBill, quarterOf } from "@/lib/filing-bills";
import { billTextVersion } from "@/lib/policy-passages";
import { companyBySlug, snapshot } from "@/lib/snapshot";
import { directoryFilters, type DirectoryParams } from "@/lib/directory";
import { withQuery } from "@/lib/query";
import { LoadingState } from "@/components/loading-state";
import { BillTechTies } from "./tech-ties";
import { EvidenceTimeline } from "./evidence-timeline";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<DirectoryParams & { client?: string; from?: string; evidence?: string }>;
};

export function generateStaticParams() {
  return bills.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const removed = excludedMeasure(slug);
  if (removed) return { title: removed.label + " · Outside AI coverage · Lobbied", robots: { index: false } };
  const card = shareCard("bills", slug);
  if (!card) notFound();
  return shareMetadata(card);
}

export default function BillPage(props: Props) {
  return (
    <Suspense fallback={<LoadingState label="Loading bill…" />}>
      <BillContent {...props} />
    </Suspense>
  );
}

async function BillContent({ params, searchParams }: Props) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const bill = billBySlug(slug);
  if (!bill) {
    const removed = excludedMeasure(slug);
    if (!removed) notFound();
    return (
      <main className="page-shell gap-5">
        <Link href="/bills" className="text-sm text-primary">← AI bills in Congress</Link>
        <PageHeading eyebrow="119th Congress" title={removed.label}>
          An earlier title search matched this measure in error. It is excluded from AI bill counts.{" "}
          <SourceLink href={removed.url}>View the official record on Congress.gov</SourceLink>
        </PageHeading>
      </main>
    );
  }
  const back = typeof query.from === "string" && query.from.startsWith("/bills?") ? query.from : "/bills";
  const pending = bill.introduced && quarterOf(bill.introduced) > snapshot.latestPeriodId;
  const held = heldFilingsForBill(slug);

  const sponsor = legislatorById(bill.sponsor);
  const cosponsors = bill.cosponsors.map((c) => legislatorById(c.id)).filter((p) => p != null);
  const parties = cosponsors.reduce<Record<string, number>>((acc, p) => {
    const key = partyLetter(p.party) || "?";
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {});
  const votes = votesForBill(slug);
  const outgoing = migrationsFrom(slug).filter((m) => !m.companion);
  const incoming = migrationsInto(slug).filter((m) => !m.companion);
  const companions = [...migrationsFrom(slug), ...migrationsInto(slug)].filter((m) => m.companion);
  const steps = versions[slug] ?? [];

  const clients = billClients(slug);
  const timeline = billTimeline(bill, clients);
  const ties = billTies(bill, clients);
  const preview = tiePreview(ties);
  const byFirm = new Map(ties.map(tie => [tie.slug, tie]));
  const origin = query.client && (clients.has(query.client) || byFirm.has(query.client)) ? query.client : null;
  const profileHref = (client: string) => withQuery(`/companies/${client}`, {
    ...(client === origin ? directoryFilters(query) : { window: "all", chamber: "any" }),
    tab: "bills",
  });
  // Match the directory's full list, including firms beyond the logo preview.
  const firms = visibleTies(preview, false).slugs.map(id => {
    const company = companyBySlug(id);
    return {
      ...byFirm.get(id)!,
      name: company?.name ?? extraNames[id],
      href: profileHref(id),
    };
  });
  const lobbyists = snapshot.companies.flatMap((company) => {
    const filings = clients.get(company.slug);
    return filings ? [{ company, filings }] : [];
  }).sort((a, b) => b.filings.length - a.filings.length || a.company.name.localeCompare(b.company.name));

  const related = bill.related.map((r) => ({ ...r, known: billBySlug(r.slug) })).filter((r) => r.known);

  return (
    <main className="page-shell gap-6 [overflow-wrap:anywhere]">
      <div className="space-y-2">
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          {origin ? <Link href={profileHref(origin)} className="hover:text-foreground">← {companyBySlug(origin)?.name ?? extraNames[origin]}</Link> : null}
          <Link href={back} className="hover:text-foreground">← {back === "/bills" ? "All AI bills" : "Back to results"}</Link>
        </div>
        <PageHeading eyebrow={`${bill.label} · ${bill.congress}th Congress`} title={bill.title}>
          {bill.officialTitle !== bill.title ? bill.officialTitle : null}
        </PageHeading>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <StagePill stage={bill.stage} />
          {bill.scope === "provision" && <Pill tone="info">Reviewed AI provision</Pill>}
          {!bill.versions.length && <Pill>Text pending</Pill>}
          {bill.vehicle ? <Pill tone="info">Large bill tracked for AI provisions</Pill> : null}
          <a href="#tech-ties" className="font-medium text-primary underline-offset-2 hover:underline">
            Tech ties{ties.length ? ` (${ties.length})` : ""}
          </a>
          {timeline.days.length > 0 && <a href="#evidence-timeline" className="font-medium text-primary underline-offset-2 hover:underline">Timeline</a>}
          <SourceLink href={bill.url}>Congress.gov record</SourceLink>
          {bill.provisionUrl && <SourceLink href={bill.provisionUrl}>{bill.inclusionReason}</SourceLink>}
          <FollowButton kind="bill" slug={bill.slug} name={`${bill.label} ${bill.title}`} />
        </div>
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Sponsor"
          value={
            <span className="inline-flex items-center gap-2 text-lg sm:text-xl">
              {sponsor ? <PartyMark party={sponsor.party} /> : null}
              {sponsor?.name ?? bill.sponsorName ?? "None listed"}
            </span>
          }
          note={sponsor ? `${partyLetter(sponsor.party)}-${sponsor.state}` : undefined}
          href={sponsor ? `/people/${sponsor.slug}` : undefined}
        />
        <Stat label="Cosponsors" value={cosponsors.length} href={cosponsors.length ? "#cosponsors" : undefined} note={Object.entries(parties).map(([k, v]) => `${v} ${k}`).join(" · ") || "None"} />
        <Stat label="Introduced" value={<span className="text-lg sm:text-xl">{formatDay(bill.introduced)}</span>} />
        <Stat label="Clients naming this bill" value={pending ? <span className="text-base">Awaiting filings</span> : lobbyists.length} note={`Through ${snapshot.periods.at(-1)?.label}`} href="#lobbying" />
      </section>

      {cosponsors.length > 0 && (
        <details id="cosponsors" className="text-sm">
          <summary className="cursor-pointer font-medium text-primary">{cosponsors.length === 1 ? "View cosponsor" : `View all ${cosponsors.length} cosponsors`}</summary>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {cosponsors.map((person) => (
              <li key={person.id}>
                <Link className="inline-flex items-center gap-1.5 hover:underline" href={`/people/${person.slug}`}>
                  <PartyMark party={person.party} />{person.name} ({partyLetter(person.party)}-{person.state})
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}

      {bill.summary ? (
        <Card>
          <CardHeader>
            <CardTitle>What the bill does</CardTitle>
            <CardDescription>{bill.summaryExcerpt ? "Excerpt from the Congressional Research Service summary." : "Summary by the Congressional Research Service."}{" "}
              <SourceLink href={bill.url + "/summary"}>Full summary on Congress.gov</SourceLink></CardDescription>
          </CardHeader>
          <CardContent className="text-sm leading-6">{bill.summary}</CardContent>
        </Card>
      ) : null}

      {timeline.days.length > 0 && <EvidenceTimeline key={"timeline-" + slug} {...timeline} />}

      <BillTechTies
        key={slug + (query.evidence === "lobbying" ? "-lobbying" : "")}
        showLobbying={query.evidence === "lobbying"}
        firms={firms}
        direct={preview.direct}
        nonprofit={preview.nonprofit}
        pending={Boolean(pending)}
      />

      {outgoing.length + incoming.length + companions.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Shared legislative wording</CardTitle>
            <CardDescription>
              Version dates show when the wording appeared. A match alone cannot establish who wrote it or which bill came first.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {[...outgoing, ...incoming].map((item) => {
              const isOut = item.from === slug;
              const other = billBySlug(isOut ? item.to : item.from);
              const from = billTextVersion(item.from, item.fromUrl, item.fromVersion);
              const to = billTextVersion(item.to, item.toUrl, item.toVersion);
              return (
                <div id={`shared-${other?.slug}`} key={`${item.from}-${item.to}`} className="scroll-mt-20 rounded-lg border border-border p-3">
                  <p className="text-sm">
                    Similar wording in{" "}
                    <Link href={`/bills/${other?.slug}`} className="font-semibold underline-offset-2 hover:underline">
                      {other?.label} {other?.title}
                    </Link>
                  </p>
                  <p className="mt-1 text-sm leading-6">
                    <SourceLink href={item.fromUrl}>{item.fromLabel} · {from.label} · {formatDay(from.date)}</SourceLink>
                    {" and "}
                    <SourceLink href={item.toUrl}>{item.toLabel} · {to.label} · {formatDay(to.date)}</SourceLink>
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {item.chronology === "unknown" ? "The source catalog does not date both versions." :
                      item.chronology === "same-day" ? "Both versions are dated the same day." :
                      `The ${item.chronology === "source-earlier" ? item.fromLabel : item.toLabel} version is dated earlier.`}
                  </p>
                  {item.absentFrom.some((v) => v.code === "enr") && (
                    <p className="mt-1 text-sm font-semibold">
                      No match in the <SourceLink href={item.absentFrom.find((v) => v.code === "enr")!.url}>
                        enrolled text of {item.toLabel}
                      </SourceLink>.
                    </p>
                  )}
                  {item.absentFrom.some((v) => v.code !== "enr") && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      No match in {item.toLabel} versions · {item.absentFrom.filter((v) => v.code !== "enr").map((v) => v.name).join(", ")}
                    </p>
                  )}
                  <details className="mt-2 text-xs text-muted-foreground">
                    <summary className="cursor-pointer">How we compared these versions</summary>
                    <p className="mt-2 leading-5">{Math.round(item.share * 100)}% of eligible eight-word sequences in {item.fromLabel}
                      {" "}matched {item.toLabel} in the strongest version pairing ({item.matchedRuns} of {item.totalRuns}).
                      Common wording and boilerplate sections are excluded. Section percentages use the same method.</p>
                    <p className="mt-2">Versions of {item.toLabel} with a match · {item.carriedIn.map((v) => v.name).join(", ")}</p>
                  </details>
                  {item.sections.map((section) => (
                    <details key={section.from + section.to} className="mt-2">
                      <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                        {section.from} and {section.to}
                      </summary>
                      <div className="mt-3">
                        <p className="mb-2 text-xs text-muted-foreground">{Math.round(section.share * 100)}% of eligible eight-word sequences from this {item.fromLabel} section matched somewhere in {item.toLabel}. Selected passages below.</p>
                        <TextDiff
                          before={{ ...from, label: `${item.fromLabel} · ${from.label}`, text: section.fromText }}
                          after={{ ...to, label: `${item.toLabel} · ${to.label}`, text: section.toText }}
                        />
                      </div>
                    </details>
                  ))}
                </div>
              );
            })}
            {companions.length > 0 ? (
              <p className="text-sm text-muted-foreground">
                Companion or identically titled bills:{" "}
                {companions.map((item, index) => {
                  const other = item.from === slug ? item.to : item.from;
                  return (
                    <span key={other}>
                      {index > 0 ? ", " : ""}
                      <Link href={`/bills/${other}`} className="underline underline-offset-2">
                        {billBySlug(other)?.label}
                      </Link>
                    </span>
                  );
                })}
                .
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {steps.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>How the text changed between versions</CardTitle>
            <CardDescription>
              Open a section to compare published versions. Highlights mark wording unique to each passage.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {steps.map((step) => (
              <div key={step.from + step.to} className="rounded-lg border border-border p-3">
                <p className="text-sm font-semibold">
                  {step.fromName} → {step.toName}{" "}
                  <span className="font-normal text-muted-foreground">
                    · <SourceLink href={step.fromUrl}>before</SourceLink> · <SourceLink href={step.toUrl}>after</SourceLink>
                  </span>
                </p>
                <div className="mt-2 space-y-2">
                  {step.sections.map((section) => (
                    <details key={section.kind + section.section}>
                      <summary className="cursor-pointer text-xs">
                        <Pill>{section.kind}</Pill>{" "}
                        {section.section}
                      </summary>
                      <div className="mt-3">
                        <TextDiff
                          before={{ ...billTextVersion(slug, step.fromUrl, step.fromName), label: `Original · ${step.fromName}`, text: section.before }}
                          after={{ ...billTextVersion(slug, step.toUrl, step.toName), label: `Revised · ${step.toName}`, text: section.after }}
                        />
                      </div>
                    </details>
                  ))}
                  {step.more > 0 ? <p className="text-xs text-muted-foreground">{step.more} more sections changed.</p> : null}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <Card id="lobbying">
        <CardHeader>
          <CardTitle>Who named {bill.label} in a lobbying report?</CardTitle>
          <CardDescription>
            Clients appear once, including those represented by outside firms. A mention reveals no stance or amount spent on this bill.
            Covers {snapshot.periods[0]?.label} through {snapshot.periods.at(-1)?.label}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!lobbyists.length ? (
            <EmptyNote>{pending ? "This measure was introduced after the latest reporting quarter. Awaiting filings." : "No matching disclosures in the filings we track."}</EmptyNote>
          ) : (
            <ul className="divide-y divide-border">
              {lobbyists.map(({ company, filings }) => (
                <li key={company.slug} className="space-y-1 py-3">
                  <CompanyIdentity slug={company.slug} name={company.name} href={profileHref(company.slug)} />
                  <BillFilings filings={filings} />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {held.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">References excluded from client counts ({held.length})</summary>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">
            Congress reuses measure numbers. These references conflict with the introduction date, reporting quarter or title.
            They remain available for review.
          </p>
          <ul className="mt-2 divide-y text-xs">
            {held.map(({ filing, reason }) => (
              <li key={filing.uuid} className="py-2 leading-5">
                <SourceLink href={filing.documentUrl}>{filing.clientName} · {registrantLabel(filing)}</SourceLink>
                {" · "}{formatDay(filing.posted)} · {reason}
              </li>
            ))}
          </ul>
        </details>
      )}
      {votes.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Recorded votes</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {votes.map((vote) => (
              <div key={vote.id + (vote.amendment ?? "")} className="rounded-lg border border-border p-3 text-sm">
                <p className="font-medium">
                  {vote.chamber} roll call {vote.roll} · {vote.kind} · {formatDay(vote.date)}
                </p>
                <p className="text-muted-foreground">{vote.amendment ? `${vote.amendment}: ${vote.purpose}` : vote.question}</p>
                <p className="mt-1">
                  {vote.result}: {vote.yes} yes, {vote.no} no · <SourceLink href={vote.url}>Official roll call</SourceLink>
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {bill.amendments.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Amendments{bill.vehicle ? " on AI" : ""}</CardTitle>
            <CardDescription>{bill.amendments.length} listed in the official record.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border text-sm">
              {bill.amendments.map((amendment) => {
                const person = legislatorById(amendment.sponsor);
                return (
                  <li key={amendment.number} className="py-2">
                    <p>
                      <span className="font-medium">{amendment.number}</span>{" "}
                      {person ? (
                        <span className="inline-flex items-center gap-1.5">
                          <PartyMark party={person.party} />
                          <Link href={`/people/${person.slug}`} className="underline-offset-2 hover:underline">
                            {person.name}
                          </Link>
                        </span>
                      ) : (
                        amendment.sponsorName
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">{amendment.purpose || amendment.latest}</p>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Actions</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="space-y-2 text-sm">
            {bill.actions.map((action, index) => (
              <li key={index} className="grid grid-cols-[5.5rem_1fr] gap-3">
                <span className="text-xs text-muted-foreground tabular-nums">{formatDay(action.date)}</span>
                <span>{action.text}</span>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      {bill.inclusionReason && <p className="text-xs text-muted-foreground">Why we track this measure · {bill.inclusionReason}</p>}
      {bill.versions.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          Text versions:{" "}
          {bill.versions.map((version, index) => (
            <span key={version.type + index}>
              {index > 0 ? " · " : ""}
              {version.url ? <SourceLink href={version.url}>{version.type}</SourceLink> : version.type}
            </span>
          ))}
        </p>
      ) : null}
      {related.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          Related bills:{" "}
          {related.map((r, index) => (
            <span key={r.slug}>
              {index > 0 ? ", " : ""}
              <Link href={`/bills/${r.slug}`} className="underline underline-offset-2">
                {r.known?.label}
              </Link>
            </span>
          ))}
        </p>
      ) : null}
    </main>
  );
}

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
  formatDay,
  legislatorById,
  migrationsFrom,
  migrationsInto,
  partyLetter,
  versions,
  votesForBill,
} from "@/lib/congress";
import { BillFilings } from "@/components/bill-filings";
import { billClients } from "@/lib/filing-bills";
import { billTextVersion } from "@/lib/policy-passages";
import { companyBySlug, snapshot } from "@/lib/snapshot";
import { directoryFilters, type DirectoryParams } from "@/lib/directory";
import { withQuery } from "@/lib/query";
import { LoadingState } from "@/components/loading-state";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<DirectoryParams & { client?: string }>;
};

export function generateStaticParams() {
  return bills.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props) {
  const card = shareCard("bills", (await params).slug);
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
  if (!bill) notFound();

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
  const origin = query.client && clients.has(query.client) ? companyBySlug(query.client) : null;
  const profileHref = (client: string) => withQuery(`/companies/${client}`, {
    ...(client === origin?.slug ? directoryFilters(query) : { window: "all", chamber: "any" }),
    tab: "bills",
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
          {origin ? <Link href={profileHref(origin.slug)} className="hover:text-foreground">← {origin.name}</Link> : null}
          <Link href="/bills" className="hover:text-foreground">← All AI bills</Link>
        </div>
        <PageHeading eyebrow={`${bill.label} · 119th Congress`} title={bill.title}>
          {bill.officialTitle !== bill.title ? bill.officialTitle : null}
        </PageHeading>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <StagePill stage={bill.stage} />
          {bill.vehicle ? <Pill tone="info">Large bill tracked for AI provisions</Pill> : null}
          <SourceLink href={bill.url}>Congress.gov record</SourceLink>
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
        <Stat label="Cosponsors" value={cosponsors.length} note={Object.entries(parties).map(([k, v]) => `${v} ${k}`).join(" · ") || "None"} />
        <Stat label="Introduced" value={<span className="text-lg sm:text-xl">{formatDay(bill.introduced)}</span>} note={bill.committees[0]} />
        <Stat label="Named in lobbying filings" value={lobbyists.length} note={`Clients since ${snapshot.periods[0]?.label}`} href="#lobbying" />
      </section>

      {bill.summary ? (
        <Card>
          <CardHeader>
            <CardTitle>What the bill does</CardTitle>
            <CardDescription>Summary by the Congressional Research Service, as published on Congress.gov.</CardDescription>
          </CardHeader>
          <CardContent className="text-sm leading-6">{bill.summary}</CardContent>
        </Card>
      ) : null}

      {outgoing.length + incoming.length + companions.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Shared language across bills</CardTitle>
            <CardDescription>
              Compare matching passages with other bills. Shared wording alone cannot establish who wrote it.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {[...outgoing, ...incoming].map((item) => {
              const isOut = item.from === slug;
              const other = billBySlug(isOut ? item.to : item.from);
              const from = billTextVersion(item.from, item.fromUrl, item.fromVersion);
              const to = billTextVersion(item.to, item.toUrl, item.toVersion);
              return (
                <div key={`${item.from}-${item.to}`} className="rounded-lg border border-border p-3">
                  <p className="text-sm">
                    Similar wording in{" "}
                    <Link href={`/bills/${other?.slug}`} className="font-semibold underline-offset-2 hover:underline">
                      {other?.label} {other?.title}
                    </Link>
                    {isOut ? `, in ${item.carriedIn.map((v) => v.name.toLowerCase()).join(", ")}.` : "."}
                    {isOut && item.absentFrom.length > 0
                      ? ` Absent from ${item.absentFrom.map((v) => v.name.toLowerCase()).join(", ")}.`
                      : ""}
                  </p>
                  {item.sections.map((section) => (
                    <details key={section.from + section.to} className="mt-2">
                      <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                        {section.from} → {section.to} · {Math.round(section.share * 100)}% shared wording
                      </summary>
                      <div className="mt-3">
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
          <CardTitle>Lobbying disclosures that name {bill.label}</CardTitle>
          <CardDescription>
            Clients appear once, including those represented by outside firms. A mention reveals no stance or amount spent on this bill.
            Covers {snapshot.periods[0]?.label} through {snapshot.periods.at(-1)?.label}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!lobbyists.length ? (
            <EmptyNote>No matching disclosures in the filings we track.</EmptyNote>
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

      {votes.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Recorded votes</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {votes.map((vote) => (
              <div key={vote.id + (vote.amendment ?? "")} className="rounded-lg border border-border p-3 text-sm">
                <p className="font-medium">
                  {vote.chamber} roll call {vote.roll} · {formatDay(vote.date)}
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
              {bill.amendments.slice(0, 25).map((amendment) => {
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
            {bill.actions.slice(0, 30).map((action, index) => (
              <li key={index} className="grid grid-cols-[5.5rem_1fr] gap-3">
                <span className="text-xs text-muted-foreground tabular-nums">{formatDay(action.date)}</span>
                <span>{action.text}</span>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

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

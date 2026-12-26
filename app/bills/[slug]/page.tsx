import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { CompanyIdentity } from "@/components/company-logo";
import { FollowButton } from "@/components/follow-button";
import { PartyMark } from "@/components/party-mark";
import { EmptyNote, PageHeading, Pill, SourceLink, StagePill, Stat, TextDiff } from "@/components/ui-bits";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  billBySlug,
  formatDay,
  legislatorById,
  migrationsFrom,
  migrationsInto,
  partyLetter,
  versions,
  votesForBill,
} from "@/lib/congress";
import { formatCompactMoney } from "@/lib/format";
import { snapshot } from "@/lib/snapshot";
import { LoadingState } from "@/components/loading-state";

export default function BillPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={<LoadingState label="Loading bill…" />}>
      <BillContent params={params} />
    </Suspense>
  );
}

async function BillContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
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

  const lobbyists = snapshot.companies
    .map((company) => {
      const quarters = Object.entries(company.byPeriod)
        .filter(([, entry]) => (entry.bills ?? []).includes(slug))
        .map(([pid]) => pid);
      return quarters.length ? { company, quarters } : null;
    })
    .filter((item) => item != null)
    .sort((a, b) => b.company.allPeriodAmount - a.company.allPeriodAmount);

  const related = bill.related.map((r) => ({ ...r, known: billBySlug(r.slug) })).filter((r) => r.known);

  return (
    <main className="page-shell gap-6">
      <div className="space-y-2">
        <Link href="/bills" className="text-sm text-muted-foreground hover:text-foreground">
          ← All AI bills
        </Link>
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
        <Stat label="Named in lobbying filings" value={lobbyists.length} note="Organizations, 2025 Q1 onward" href="#lobbying" />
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
            <CardTitle>Where this text went, and where it came from</CardTitle>
            <CardDescription>
              Sections matched word for word against every other AI bill and the large defense and budget bills.
              Shared language shows the text moved between bills. It does not show who moved it.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {[...outgoing, ...incoming].map((item) => {
              const isOut = item.from === slug;
              const other = billBySlug(isOut ? item.to : item.from);
              return (
                <div key={`${item.from}-${item.to}`} className="rounded-lg border border-border p-3">
                  <p className="text-sm">
                    {isOut ? "Text from this bill appears in " : "This bill contains text from "}
                    <Link href={`/bills/${other?.slug}`} className="font-semibold underline-offset-2 hover:underline">
                      {other?.label} {other?.title}
                    </Link>
                    {isOut ? `, in ${item.carriedIn.map((v) => v.name.toLowerCase()).join(", ")}.` : "."}
                    {isOut && item.absentFrom.length > 0
                      ? ` Not found in: ${item.absentFrom.map((v) => v.name.toLowerCase()).join(", ")}.`
                      : ""}
                  </p>
                  {item.sections.slice(0, 2).map((section) => (
                    <details key={section.from + section.to} className="mt-2">
                      <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                        {section.from} → {section.to} · {Math.round(section.share * 100)}% shared wording
                      </summary>
                      <div className="mt-2 grid gap-3 md:grid-cols-2">
                        <div>
                          <p className="mb-1 text-xs font-semibold">
                            <SourceLink href={item.fromUrl}>{item.fromLabel}, {item.fromVersion}</SourceLink>
                          </p>
                          <p className="max-h-72 overflow-y-auto text-xs leading-5 text-muted-foreground">{section.fromText}</p>
                        </div>
                        <div>
                          <p className="mb-1 text-xs font-semibold">
                            <SourceLink href={item.toUrl}>{item.toLabel}, {item.toVersion}</SourceLink>
                          </p>
                          <TextDiff before={section.fromText} after={section.toText} />
                        </div>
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
              Section by section. Green text was added, struck red text was removed. Committee prints that only
              restyle the text are skipped.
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
                        <Pill tone={section.kind === "added" ? "good" : section.kind === "removed" ? "bad" : "info"}>{section.kind}</Pill>{" "}
                        {section.section}
                      </summary>
                      <div className="mt-2 max-h-80 overflow-y-auto">
                        {section.kind === "changed" ? (
                          <TextDiff before={section.before ?? ""} after={section.after ?? ""} />
                        ) : (
                          <p className="text-xs leading-5 text-muted-foreground">{section.after ?? section.before}</p>
                        )}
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
          <CardTitle>Organizations whose lobbying filings name this bill</CardTitle>
          <CardDescription>
            A filing that names a bill shows the bill was lobbied on. It does not show whether the organization
            supported or opposed it. Amounts are each organization&apos;s all-issue lobbying total across the seven
            quarters, shown for scale.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {lobbyists.length === 0 ? (
            <EmptyNote>No filing from 2025 Q1 through {snapshot.periods.at(-1)?.label} names this bill.</EmptyNote>
          ) : (
            <ul className="divide-y divide-border">
              {lobbyists.slice(0, 40).map(({ company, quarters }) => (
                <li key={company.slug} className="flex items-center justify-between gap-3 py-2">
                  <CompanyIdentity slug={company.slug} name={company.name} href={`/companies/${company.slug}`} />
                  <span className="shrink-0 text-right text-xs text-muted-foreground">
                    {quarters.map((pid) => snapshot.periods.find((p) => p.id === pid)?.label.replace("20", "")).join(", ")}
                    <span className="block font-medium text-foreground tabular-nums">{formatCompactMoney(company.allPeriodAmount)}</span>
                  </span>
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
              {version.url ? <SourceLink href={version.url.replace("/xml/", "/html/").replace("/xml", "/html")}>{version.type}</SourceLink> : version.type}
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

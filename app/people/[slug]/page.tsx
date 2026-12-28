import Link from "next/link";
import { RecordLinks, MemberLobbyingLinks } from "@/components/nonprofit-links";
import { electionLinksForCandidate } from "@/lib/nonprofit-election";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { shareCard, shareMetadata } from "@/lib/share-card";
import { CompanyIdentity } from "@/components/company-logo";
import { FollowButton } from "@/components/follow-button";
import { PartyMark } from "@/components/party-mark";
import { EmptyNote, PageHeading, Pill, SourceLink, StagePill, Stat } from "@/components/ui-bits";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  congressLabel,
  billLabel,
  billsCosponsoredBy,
  billsSponsoredBy,
  formatDay,
  legislatorBySlug,
  legislators,
  seatLabel,
  votesForMember,
} from "@/lib/congress";
import { isStandaloneBill } from "@/lib/dashboard";
import { companySlugForEntity } from "@/lib/evidence";
import { cycleQuery, fec, entityName, independentForCandidate, pacGiftsForCandidate, seatLabel as raceLabel } from "@/lib/fec";
import { formatMoney } from "@/lib/format";
import { LoadingState } from "@/components/loading-state";
import { memberCompanyTies } from "@/lib/campaign-ties";
import { memberBillTies } from "@/lib/member-bill-ties";
import { MemberBillConnections } from "./bill-connections";
import { MemberCompanyTies } from "./company-ties";

export function generateStaticParams() {
  return legislators.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const card = shareCard("people", (await params).slug);
  if (!card) notFound();
  return shareMetadata(card);
}

export default function PersonPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={<LoadingState label="Loading profile…" />}>
      <PersonContent params={params} />
    </Suspense>
  );
}

async function PersonContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const person = legislatorBySlug(slug);
  if (!person) notFound();

  const authored = billsSponsoredBy(person.id);
  const joined = billsCosponsoredBy(person.id);
  const sponsored = authored.filter(isStandaloneBill);
  const cosponsored = joined.filter(isStandaloneBill);
  const resolutions = [...authored, ...joined].filter((b) => b.type.endsWith("res"));
  const campaignPeriod = `${fec.cycle - 1}–${String(fec.cycle).slice(-2)}`;
  const votes = votesForMember(person.id);
  const outside = person.fec.flatMap((id) => independentForCandidate(id));
  const ties = memberCompanyTies(person.id);
  const pacGifts = person.fec.flatMap((id) => pacGiftsForCandidate(id))
    .filter((gift) => !ties.some((tie) => tie.company.slug === gift.entity))
    .sort((a, b) => b.amount - a.amount);
  const raceNote = (side: "support" | "oppose") => {
    const races = [...new Set(outside.filter(row => row.side === side).map(raceLabel))];
    return [...races, `${campaignPeriod} cycle, itemized`].join(" · ");
  };
  const support = outside.filter((o) => o.side === "support").reduce((s, o) => s + o.amount, 0);
  const oppose = outside.filter((o) => o.side === "oppose").reduce((s, o) => s + o.amount, 0);

  return (
    <main className="page-shell gap-6">
      <div className="space-y-2">
        <Link href="/people" className="text-sm text-muted-foreground hover:text-foreground">
          ← Members of Congress
        </Link>
        <PageHeading
          eyebrow={seatLabel(person)}
          title={
            <span className="inline-flex items-center gap-3">
              <PartyMark party={person.party} className="size-2.5" />
              {person.name}
            </span>
          }
        >
          {person.chamber} member since {person.since}
          {person.current ? "" : ` · left office ${formatDay(person.termEnd)}`}. <SourceLink href={person.url}>Congress.gov</SourceLink>
          {person.fec.map((id) => (
            <span key={id}>
              {" · "}
              <SourceLink href={`https://www.fec.gov/data/candidate/${id}/?cycle=${fec.cycle}`}>
                FEC {id.startsWith("S") ? "Senate" : id.startsWith("H") ? "House" : "presidential"} record
              </SourceLink>
            </span>
          ))}
        </PageHeading>
        <div className="flex flex-wrap items-center gap-4">
          <FollowButton kind="person" slug={person.slug} name={person.name} />
          <a className="home-link text-sm" href="#bill-connections">Bill connections ↓</a>
        </div>
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="AI bills sponsored" value={sponsored.length} />
        <Stat label="AI bills cosponsored" value={cosponsored.length} />
        <Stat label="Tracked AI PAC spending for" value={formatMoney(support)} note={raceNote("support")} />
        <Stat label="Tracked AI PAC spending against" value={formatMoney(oppose)} note={raceNote("oppose")} />
      </section>

      <MemberCompanyTies member={person} ties={ties} />
      <MemberBillConnections congressLabel={congressLabel} member={person.name} rows={memberBillTies(person.id, [...authored, ...joined])} />
      <MemberLobbyingLinks id={person.id} />
      <RecordLinks links={electionLinksForCandidate(person.fec)} heading="Related campaign records" />

      {person.committees.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {person.committees.map((committee) => (
            <Pill key={committee.name}>
              {committee.name}
              {committee.title ? ` · ${committee.title}` : ""}
            </Pill>
          ))}
        </div>
      ) : null}

      {outside.length > 0 || pacGifts.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Other PAC activity</CardTitle>
            <CardDescription>
              Super PAC spending is independent of the campaign. PAC contributions go to the campaign. Neither shows why the money was given.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {outside.length > 0 ? (
              <ul className="divide-y divide-border text-sm">
                {outside.map((item) => (
                  <li key={item.committeeId + item.candidateId + item.side} className="flex items-center justify-between gap-3 py-2">
                    <span>
                      <Link href={`/money/${item.committee}${cycleQuery(fec.cycle)}`} className="inline-flex min-h-7 items-center font-medium underline-offset-2 hover:underline">
                        {entityName(item.committee)}
                      </Link>
                      <span className="block text-xs text-muted-foreground [&_a]:inline-flex [&_a]:min-h-7 [&_a]:items-center">
                        {raceLabel(item)} · {formatDay(item.first)} – {formatDay(item.last)} · <SourceLink href={item.sourceUrl}>FEC records</SourceLink>
                      </span>
                    </span>
                    <span className="text-right">
                      <Pill tone={item.side === "support" ? "good" : "bad"}>{item.side === "support" ? "For" : "Against"}</Pill>
                      <span className="mt-1 block font-medium tabular-nums">{formatMoney(item.amount)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            {pacGifts.length > 0 ? (
              <div>
                <p className="mb-2 text-xs font-semibold text-muted-foreground">PAC contributions to candidates, {campaignPeriod}</p>
                <ul className="divide-y divide-border">
                  {pacGifts.map((gift) => (
                    <li key={gift.committeeId + gift.candidateId} className="flex items-center justify-between gap-3 py-2">
                      <div className="min-w-0">
                        <CompanyIdentity slug={gift.entity} name={`${entityName(gift.entity)} PAC`}
                          href={`/companies/${companySlugForEntity(gift.entity) ?? gift.entity}?tab=money`} />
                        <span className="text-xs text-muted-foreground">{raceLabel(gift)}</span>
                      </div>
                      <SourceLink href={gift.sourceUrl}>{formatMoney(gift.amount)}</SourceLink>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Votes on AI measures</CardTitle>
        </CardHeader>
        <CardContent>
          {votes.length === 0 ? (
            <EmptyNote>No recorded vote on an AI bill or AI amendment in this Congress.</EmptyNote>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {votes.map(({ vote, position }) => (
                <li key={vote.id + (vote.amendment ?? "")} className="flex items-start justify-between gap-3 py-2">
                  <span>
                    <Link href={`/bills/${vote.bill}`} className="inline-flex min-h-7 items-center font-medium underline-offset-2 hover:underline">
                      {vote.amendment ? `${vote.amendment} to ` : ""}
                      {billLabel(vote.bill)}
                    </Link>
                    <span className="block text-xs text-muted-foreground">
                      {vote.amendment ? vote.purpose : vote.question} · {formatDay(vote.date)} · {vote.result} {vote.yes}–{vote.no} ·{" "}
                      <SourceLink href={vote.url}>Roll call</SourceLink>
                    </span>
                  </span>
                  <Pill tone={position === "Yea" || position === "Aye" ? "good" : position === "Nay" || position === "No" ? "bad" : "neutral"}>{position}</Pill>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <section className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>AI bills sponsored</CardTitle>
          </CardHeader>
          <CardContent>
            {sponsored.length === 0 ? (
              <EmptyNote>None in this Congress.</EmptyNote>
            ) : (
              <ul className="divide-y divide-border text-sm">
                {sponsored.map((bill) => (
                  <li key={bill.slug} className="py-2">
                    <Link href={`/bills/${bill.slug}`} className="inline-flex min-h-7 items-center font-medium underline-offset-2 hover:underline">
                      {bill.label}
                    </Link>{" "}
                    {bill.title}
                    <span className="mt-1 block">
                      <StagePill stage={bill.stage} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>AI bills cosponsored</CardTitle>
          </CardHeader>
          <CardContent>
            {cosponsored.length === 0 ? (
              <EmptyNote>None in this Congress.</EmptyNote>
            ) : (
              <ul className="divide-y divide-border text-sm">
                {cosponsored.map((bill) => (
                  <li key={bill.slug} className="py-2">
                    <Link href={`/bills/${bill.slug}`} className="inline-flex min-h-7 items-center font-medium underline-offset-2 hover:underline">
                      {bill.label}
                    </Link>{" "}
                    {bill.title}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>
      {resolutions.length > 0 && (
        <section className="space-y-3 border-t pt-4">
          <h2 className="font-heading text-lg font-semibold">AI resolutions ({resolutions.length})</h2>
          <p className="text-xs text-muted-foreground">Resolutions are separate from the standalone bill counts above.</p>
          <ul className="space-y-2 text-sm">
            {resolutions.map((bill) => (
              <li key={bill.slug}>
                {bill.sponsor === person.id ? "Sponsored" : "Cosponsored"}{" "}
                <Link href={`/bills/${bill.slug}`} className="font-medium text-primary hover:underline">{bill.label}</Link> · {bill.title}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

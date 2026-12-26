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
  billsCosponsoredBy,
  billsSponsoredBy,
  formatDay,
  legislatorBySlug,
  legislators,
  seatLabel,
  votesForMember,
} from "@/lib/congress";
import { entityName, independentForCandidate, pacGiftsForCandidate } from "@/lib/fec";
import { formatMoney } from "@/lib/format";
import { LoadingState } from "@/components/loading-state";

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

  const sponsored = billsSponsoredBy(person.id).filter((b) => !b.vehicle);
  const cosponsored = billsCosponsoredBy(person.id).filter((b) => !b.vehicle);
  const votes = votesForMember(person.id);
  const outside = person.fec.flatMap((id) => independentForCandidate(id));
  const pacGifts = person.fec.flatMap((id) => pacGiftsForCandidate(id)).sort((a, b) => b.amount - a.amount);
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
          {person.fec[0] ? (
            <>
              {" · "}
              <SourceLink href={`https://www.fec.gov/data/candidate/${person.fec[0]}/?cycle=2026`}>FEC candidate record</SourceLink>
            </>
          ) : null}
        </PageHeading>
        <FollowButton kind="person" slug={person.slug} name={person.name} />
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="AI bills sponsored" value={sponsored.length} />
        <Stat label="AI bills cosponsored" value={cosponsored.length} />
        <Stat label="Super PAC spending for" value={formatMoney(support)} note="2026 cycle, itemized" />
        <Stat label="Super PAC spending against" value={formatMoney(oppose)} note="2026 cycle, itemized" />
      </section>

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
            <CardTitle>Campaign money connected to AI companies</CardTitle>
            <CardDescription>
              Super PAC spending is independent of the campaign. Corporate PAC gifts go to the campaign within legal
              limits. Neither shows why the money was given.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {outside.length > 0 ? (
              <ul className="divide-y divide-border text-sm">
                {outside.map((item) => (
                  <li key={item.committeeId + item.side} className="flex items-center justify-between gap-3 py-2">
                    <span>
                      <Link href={`/money/${item.committee}`} className="font-medium underline-offset-2 hover:underline">
                        {entityName(item.committee)}
                      </Link>
                      <span className="block text-xs text-muted-foreground">
                        {formatDay(item.first)} – {formatDay(item.last)} · <SourceLink href={item.sourceUrl}>FEC records</SourceLink>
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
                <p className="mb-2 text-xs font-semibold text-muted-foreground">Corporate PAC gifts, 2025–2026</p>
                <ul className="divide-y divide-border">
                  {pacGifts.map((gift) => (
                    <li key={gift.committeeId} className="flex items-center justify-between gap-3 py-2">
                      <CompanyIdentity slug={gift.entity} name={`${entityName(gift.entity)} PAC`} href={`/companies/${gift.entity}`} />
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
                    <Link href={`/bills/${vote.bill}`} className="font-medium underline-offset-2 hover:underline">
                      {vote.amendment ? `${vote.amendment} to ` : ""}
                      {vote.bill.toUpperCase()}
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
                    <Link href={`/bills/${bill.slug}`} className="font-medium underline-offset-2 hover:underline">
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
                {cosponsored.slice(0, 40).map((bill) => (
                  <li key={bill.slug} className="py-2">
                    <Link href={`/bills/${bill.slug}`} className="font-medium underline-offset-2 hover:underline">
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
    </main>
  );
}

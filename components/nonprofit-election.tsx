import Link from "next/link";
import { PartyMark } from "@/components/party-mark";
import { SourceLink } from "@/components/ui-bits";
import { formatDay } from "@/lib/congress";
import { cycleLabel, cycleQuery, fec } from "@/lib/fec";
import {
  disclosureUrl, electionCycle, electionCommitteeUrl, electionRecordUrl, electionMember, electionMoney,
  electionPac, electionReviewed, electioneeringCommunications, publicKnowledgeReports, receiptCommittees, type CampaignPayment, type ReviewedPac,
} from "@/lib/nonprofit-election";

function Candidate({ id, name, party }: { id: string | null; name: string; party: string }) {
  const member = electionMember(id);
  return (
    <span className="inline-flex items-center gap-1.5">
      <PartyMark party={party} />
      {member ? <Link className="home-link" href={`/people/${member.slug}`}>{member.name}</Link>
        : id ? <SourceLink href={`https://www.fec.gov/data/candidate/${id}/?cycle=${electionCycle}`}>{name}</SourceLink> : name}
    </span>
  );
}

function Payment({ gift, committeeId }: { gift: CampaignPayment; committeeId: string }) {
  const smith = gift.ld === "cb4e5b89-5e75-4b66-8869-ced9d467331f" && gift.id === "SB23.28800";
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 py-3 text-sm">
      <div className="space-y-1">
        <SourceLink href={electionCommitteeUrl(gift.recipientId)}>
          {smith ? "Jason Smith for Congress" : gift.recipient}
        </SourceLink>
        <p className="text-xs text-muted-foreground">
          <Candidate id={gift.candidateId} name={gift.candidate} party={gift.party} />
          {" · "}{gift.recipientId} · {gift.election}
        </p>
      </div>
      <div className="text-right tabular-nums">
        <strong>{electionMoney(gift.amount)}</strong>
        <p className="text-xs text-muted-foreground">{formatDay(gift.date)}</p>
      </div>
      <p className="col-span-2 flex flex-wrap gap-x-4 text-xs">
        <SourceLink href={electionRecordUrl(committeeId, gift.date, gift.recipient)}>FEC · {gift.id}</SourceLink>
        {gift.ld && <SourceLink href={disclosureUrl(gift.ld)}>LD-203{smith ? " · entry 29" : ""}</SourceLink>}
        {gift.amount < 0 && <span>Negative adjustment</span>}
      </p>
    </li>
  );
}

function CampaignPayments({ pac, firm }: { pac: ReviewedPac; firm: boolean }) {
  // Feature one documented example, excluding it from the remaining rows.
  const featured = pac.gifts.find((g) => g.id === "SB23.28800" && pac.committeeId === "C00216127")
    ?? pac.gifts.find((g) => g.ld && g.amount > 0);
  const others = pac.gifts.filter((g) => g !== featured);
  const latest = pac.reports.at(-1);
  return (
    <div className="space-y-3">
      <div>
        <h3 className="font-semibold">{pac.name}</h3>
        <p className="text-xs text-muted-foreground">
          <SourceLink href={electionCommitteeUrl(pac.committeeId)}>FEC {pac.committeeId}</SourceLink>
          {latest ? <> · <SourceLink href={disclosureUrl(latest.id)}>LD-203 · registrant {pac.registrant}</SourceLink></> : null}
        </p>
      </div>
      <p className="max-w-3xl text-muted-foreground">
        {firm ? "The firm’s PAC reported these campaign payments. They are separate from client fees. A contribution alone cannot establish that a client funded it or that the firm contacted the candidate."
          : "ARI lists this separate PAC in its lobbying disclosures. The PAC reported the campaign payments below. The records do not trace a gift to the nonprofit to any of these payments."}
      </p>
      {featured && <ul className="max-w-3xl border-y"><Payment gift={featured} committeeId={pac.committeeId} /></ul>}
      <details className="max-w-3xl">
        <summary className="cursor-pointer font-medium text-primary">Other campaign payments and adjustments ({others.length})</summary>
        <ul className="divide-y">{others.map((gift) => <Payment key={gift.file + "-" + gift.id} gift={gift} committeeId={pac.committeeId} />)}</ul>
      </details>
      <details className="max-w-3xl text-xs text-muted-foreground">
        <summary className="cursor-pointer">How we matched the reports</summary>
        <p className="my-2">
          We use itemized FEC contributions to candidate committees, including signed adjustments.
          We omit memo entries and hold conflicting candidate IDs for review. The election code distinguishes primary and general payments.
          When contributor, recipient, amount and date match, the lobbying disclosure provides a second source for one transaction.
          Other PAC payments, such as gifts to party committees, are outside this list.
        </p>
        <ul>
          {pac.reports.map((report) => (
            <li key={report.id}>
              <SourceLink href={disclosureUrl(report.id)}>
                {report.year} {report.period === "mid_year" ? "midyear" : "year-end"} LD-203 · filed {formatDay(report.posted)}
              </SourceLink>
              {report.replaces.map((id) => (
                <span key={id}> · replaces <SourceLink href={disclosureUrl(id)}>earlier report</SourceLink></span>
              ))}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

function ActionReceipts() {
  return (
    <div className="space-y-5">
      <section id="electioneering" className="max-w-3xl scroll-mt-20 space-y-2 border-b pb-4">
        <h3 className="font-semibold">Electioneering communications by Public First Action</h3>
        {electioneeringCommunications.map((ad) => (
          <div key={ad.file + "-" + ad.image} className="space-y-1">
            <p>
              Public First Action Inc. reported paying <strong>{electionMoney(ad.amount)}</strong> to {ad.payee} on {formatDay(ad.paid)} for a communication
              naming {ad.candidates.map(({ candidateId, candidate }, index) =>
                <span key={candidateId}>{index ? ", " : ""}<Candidate id={candidateId} name={candidate} party={electionMember(candidateId)?.party ?? ""} /></span>)}.
              The reported distribution date was {formatDay(ad.distributed)}.
            </p>
            <p className="text-muted-foreground">
              The filing names candidates without specifying support or opposition. This record does not link a particular donor to the ad.
              We count this payment separately from campaign receipts and independent expenditures.
            </p>
            <SourceLink href={`https://www.fec.gov/data/electioneering-communications/?committee_id=${ad.filerId}&max_date=12-31-${electionCycle}&min_date=01-01-${electionCycle - 1}`}>
              FEC electioneering report · {ad.file}
            </SourceLink>
          </div>
        ))}
      </section>
      <div className="max-w-3xl space-y-2">
        <h3 className="font-semibold">Receipts from Public First Action</h3>
        <p className="text-muted-foreground">
          These committees identified <SourceLink href={electionCommitteeUrl("C30003586")}>Public First Action Inc.</SourceLink> as a source of receipts.
          We matched the reported names and addresses. <Link className="home-link" href={"/money/public-first-pac" + cycleQuery(electionCycle)}>Public First</Link> is a separate super PAC.
          Payments it made are excluded. Receipt values include reported services in kind.
        </p>
      </div>
      <div className="max-w-3xl divide-y border-y">
        {receiptCommittees.map(({ committee, receipts, amount }) => (
          <div className="space-y-1 py-3" key={committee.committeeId}>
            <div className="flex items-baseline justify-between gap-3">
              <Link className="home-link" href={`/money/${committee.slug}${cycleQuery(electionCycle)}`}>{committee.name}</Link>
              <strong className="shrink-0 tabular-nums">{electionMoney(amount)}</strong>
            </div>
            <p className="text-xs text-muted-foreground">
              <SourceLink href={committee.url}>FEC {committee.committeeId}</SourceLink> · Committee receipts
            </p>
            <details className="text-xs">
              <summary className="cursor-pointer text-primary">View {receipts.length} {receipts.length === 1 ? "receipt" : "receipts"}</summary>
              <ul className="divide-y">
                {receipts.map((r) => (
                  <li className="flex flex-wrap items-baseline justify-between gap-x-4 py-2" key={r.file + "-" + r.id}>
                    <div>
                      <p>{r.donor} · {formatDay(r.date)}</p>
                      <p className="my-1 text-muted-foreground">
                        {r.line === "17" ? "Other federal receipts" : "Contributions"} · {r.purpose.toLowerCase()}
                      </p>
                      <SourceLink href={electionRecordUrl(r.recipientId, r.date)}>FEC {r.id}{r.amendment === "A" ? " · amended" : ""}</SourceLink>
                    </div>
                    <span className="tabular-nums">{electionMoney(r.amount)}</span>
                  </li>
                ))}
              </ul>
            </details>
          </div>
        ))}
      </div>
      <div className="max-w-3xl space-y-2">
        <h3 className="font-semibold">Independent spending by recipient committees</h3>
        <p className="text-muted-foreground">
          These groups paid for activity supporting or opposing candidates. Campaigns did not receive these amounts.
          The records do not identify which donors funded each expenditure.
        </p>
        {receiptCommittees.map(({ committee, spending }) => spending.length > 0 ? (
          <details key={committee.committeeId}>
            <summary className="cursor-pointer font-medium text-primary">{committee.name} · {spending.length} itemized candidate records</summary>
            <ul className="divide-y">
              {spending.map((item) => (
                <li className="flex flex-wrap items-start justify-between gap-x-3 py-2" key={item.candidateId + item.side}>
                  <div>
                    {item.side === "support" ? "Supporting" : "Opposing"}{" "}
                    <Candidate id={item.candidateId} name={item.candidate} party={item.party} />
                    <p className="text-xs text-muted-foreground">
                      {formatDay(item.first)}{item.last !== item.first ? ` – ${formatDay(item.last)}` : ""}
                      {" · "}<SourceLink href={item.sourceUrl}>FEC spending</SourceLink>

                    </p>
                  </div>
                  <span className="tabular-nums">{electionMoney(item.amount)}</span>
                </li>
              ))}
            </ul>
          </details>
        ) : (
          <p key={committee.committeeId} className="text-xs text-muted-foreground">
            No itemized independent expenditures in the {committee.name} snapshot through {formatDay(committee.through)}.
          </p>
        ))}
        <p className="text-xs text-muted-foreground">The FEC snapshot dated {formatDay(fec.retrievedAt)} uses regular Schedule E filings. Provisional notices are separate.</p>
      </div>
    </div>
  );
}

function ElectionSection({ children, firm = false }: { children: React.ReactNode; firm?: boolean }) {
  return (
    <section id="election" className="scroll-mt-20 space-y-4 border-t pt-5 text-sm leading-6 [overflow-wrap:anywhere]">
      <div>
        <h2 className="home-heading">{firm ? "Firm PAC contributions" : "Campaign records"}</h2>
        <p className="text-xs text-muted-foreground">{cycleLabel(electionCycle)} federal election cycle · Reviewed {formatDay(electionReviewed)} · Separate from the selected reporting period</p>
      </div>
      {children}
    </section>
  );
}

export function NonprofitElection({ slug }: { slug: string }) {
  const pac = electionPac(slug);
  const last = publicKnowledgeReports.at(-1);
  return (
    <ElectionSection>
      {slug === "public-first-action" ? <ActionReceipts /> : slug === "public-knowledge" ? (
        <div className="max-w-3xl space-y-2 text-muted-foreground">
          {last && <p>Public Knowledge marked “No Contributions” on the organization reports listed here through {last.period === "mid_year" ? "June" : "December"} {last.year}.</p>}
          <ul className="flex flex-wrap gap-x-5 text-xs">
            {publicKnowledgeReports.map((report) => (
              <li key={report.id}>
                <SourceLink href={disclosureUrl(report.id)}>
                  LD-203 · {report.year} {report.period === "mid_year" ? "midyear" : "year-end"}{report.replaces.length ? " · amended" : ""}
                </SourceLink>
              </li>
            ))}
          </ul>
        </div>
      ) : pac && slug === "americans-for-responsible-innovation" ? (
        <CampaignPayments pac={pac} firm={false} />
      ) : (
        <p className="max-w-3xl text-muted-foreground">
          The pilot has no verified campaign transaction for this nonprofit. Coverage is incomplete.
          Any outside firm’s PAC contributions appear separately on the firm’s page.
        </p>
      )}
    </ElectionSection>
  );
}

export function FirmElection({ slug }: { slug: string }) {
  const pac = electionPac(slug);
  if (!pac || slug === "americans-for-responsible-innovation") return null;
  return <ElectionSection firm><CampaignPayments pac={pac} firm /></ElectionSection>;
}

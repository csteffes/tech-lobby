import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { CompanyLogo } from "@/components/company-logo";
import { Portrait } from "@/components/dashboard";
import { PartyMark } from "@/components/party-mark";
import { SourceLink } from "@/components/ui-bits";
import { formatDay, seatLabel } from "@/lib/congress";
import { employerRecipients, employersForMember, employerSource } from "@/lib/employer-campaigns";
import { companySlugForEntity } from "@/lib/evidence";
import { entityName, fec, type EmployerReceipt } from "@/lib/fec";
import { electionMoney } from "@/lib/nonprofit-election";

const toggle = "flex min-h-11 cursor-pointer list-none items-center gap-2 hover:text-primary [&::-webkit-details-marker]:hidden";
const arrow = "size-4 shrink-0 text-muted-foreground group-open/receipt:rotate-180";

export function ContributionScope({ entity, hasPac }: { entity: string; hasPac: boolean }) {
  if (entity === "apple" && !hasPac) {
    return <>Apple reports <SourceLink href="https://www.apple.com/public-policy-advocacy/">no company PAC</SourceLink>. This ranking uses personal gifts from tracked <SourceLink href="https://www.apple.com/newsroom/2025/12/apple-announces-executive-transitions/">Apple executives</SourceLink>.</>;
  }
  return hasPac ? "Ranked by contributions from the company’s PAC and tracked executives."
    : "Ranked by personal contributions from tracked executives. No company PAC is included.";
}

function Sources({ receipts }: { receipts: EmployerReceipt[] }) {
  return (
    <ul className="divide-y text-xs leading-5">
      {receipts.map(item => (
        <li className="py-2" key={item.committeeId}>
          <div className="flex items-start justify-between gap-2 font-semibold">
            <span className="wrap-anywhere">{item.committeeName}</span>
            <span>{electionMoney(item.amount)}</span>
          </div>
          <p className="text-muted-foreground">{item.count} {item.count === 1 ? "entry" : "entries"} · Latest {formatDay(item.last)}</p>
          <div className="flex flex-wrap items-center gap-x-3">
            <span className="text-muted-foreground">FEC receipts by reported employer</span>
            {item.employers.map(employer => (
              <SourceLink key={employer} href={employerSource(item, employer)}>{employer}</SourceLink>
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Method() {
  return (
    <details className="group/receipt text-xs leading-5 text-muted-foreground">
      <summary className={toggle + " font-medium text-primary"}>How we count individual gifts <ChevronDown className={arrow} aria-hidden /></summary>
      <p className="max-w-3xl">
        We match employer names on itemized receipts to authorized House and Senate campaign committees.
        We include signed adjustments, skip memo entries and count earmarked gifts on the recipient side only.
        We rank sitting members by amount and show equal totals alphabetically.
        These figures can include executives and are never added to the PAC and executive ranking.
        The FEC search links may include broader matches or later filings.{" "}
        <SourceLink href="https://www.fec.gov/data/browse-data/?tab=bulk-data">FEC bulk records</SourceLink> · {formatDay(fec.retrievedAt)}
      </p>
    </details>
  );
}

export function EmployerRanking({ entity, secondary = false }: { entity: string; secondary?: boolean }) {
  const { top, count, other } = employerRecipients(entity);
  if (!top.length && !other.length) return null;
  const name = entityName(entity);
  const title = entity === "xai" ? "SpaceXSI · formerly xAI" : `Personal contributions by reported employer (${count} ${count === 1 ? "member" : "members"})`;
  const pac = fec.companyPacSummaries.find(p => p.entity === entity);
  const rows = top.map(({ member, rank, tied, receipts, amount }) => (
    <li key={member.id}>
      <details className="group/receipt">
        <summary className={toggle + " min-h-14 py-2 group-open/receipt:text-primary sm:gap-4"}>
          <span className="w-4 text-xs text-muted-foreground">{tied && <><span aria-hidden>T</span><span className="sr-only">Tied at </span></>}{rank}</span>
          <Portrait id={member.id} name={member.name} />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 font-semibold"><PartyMark party={member.party} />{member.name}</span>
            <span className="text-xs text-muted-foreground">{seatLabel(member)}</span>
          </span>
          <span className="hidden h-1.5 w-[34%] rounded-xs bg-primary/10 sm:block" aria-hidden>
            <span className="block h-full rounded-xs bg-primary" style={{ width: amount / top[0].amount * 100 + "%" }} />
          </span>
          <strong className="text-right sm:w-24">{electionMoney(amount)}</strong>
          <ChevronDown className={arrow} aria-hidden />
        </summary>
        <div className="mb-3 rounded-md bg-[#f7f9fd] px-3 py-2 sm:ml-8 sm:px-5">
          <Sources receipts={receipts} />
          <Link href={"/people/" + member.slug} className="home-link inline-flex min-h-9 items-center">View member profile →</Link>
        </div>
      </details>
    </li>
  ));
  const body = <>
    <p className="mb-3 text-sm leading-5 text-muted-foreground">
      {!secondary && pac?.through && <>No matching gifts to sitting members from the <SourceLink href={pac.url}>{name} PAC</SourceLink> through {formatDay(pac.through)}.{" "}</>}
      {entity === "xai" && <>We group X.AI and SpaceXAI filings under <SourceLink href="https://media.x.ai/v1/website/public-summary-of-training-content-for-grok-121626-c15c42d5.pdf#page=1">SpaceXSI</SourceLink>. SpaceX and X Corp. are separate.{" "}</>}
      These are personal gifts from people who listed {name}{entity === "xai" ? " or a former name" : ""} as their employer.
      {secondary && count ? "These amounts can overlap with executive gifts above." : "The records don’t show that the company directed the gifts."}
    </p>
    {top.length > 0 ? <>
      <div className="flex items-baseline justify-between gap-3 border-b pb-2 text-xs text-muted-foreground">
        <span>{count > 5 ? "Top 5 of " : ""}{count} sitting {count === 1 ? "member" : "members"}</span>
        <span>Individual gifts</span>
      </div>
      <ol className="divide-y border-b">{rows.slice(0, 5)}</ol>
      {top.length > 5 && <details className="group/ties">
        <summary className={toggle + " home-link"}>
          <span className="group-open/ties:hidden">Show {top.length - 5} more tied at {electionMoney(top[4].amount)}</span>
          <span className="hidden group-open/ties:inline">Show only five</span>
          <ChevronDown size={15} aria-hidden className="group-open/ties:rotate-180" />
        </summary>
        <ol start={6} className="divide-y border-b">{rows.slice(5)}</ol>
      </details>}
    </> : <>
      <p className="font-semibold">No match to a sitting member</p>
      <p className="mt-1 text-xs text-muted-foreground">Other congressional campaigns in these records</p>
      <Sources receipts={[...other].sort((a, b) => b.amount - a.amount)} />
    </>}
    <Method />
  </>;
  return secondary ? (
    <details className="group/employer mt-2 border-t text-sm tabular-nums">
      <summary className={toggle + " justify-between font-semibold"}>{title}<ChevronDown size={16} aria-hidden className="group-open/employer:rotate-180" /></summary>
      <div id={entity === "xai" ? "spacexsi" : undefined} className="scroll-mt-32">{body}</div>
    </details>
  ) : <div className="mt-3 text-sm tabular-nums">{body}</div>;
}

export function MemberEmployers({ memberId }: { memberId: string }) {
  const rows = employersForMember(memberId);
  if (!rows.length) return null;
  return (
    <details className="group/employer mt-2 border-t">
      <summary className={toggle + " justify-between font-semibold"}>
        Personal contributions by reported employer ({rows.length})
        <ChevronDown size={16} aria-hidden className="group-open/employer:rotate-180" />
      </summary>
      <p className="mb-2 text-xs text-muted-foreground">Individual donors reported these employers. These amounts can overlap with executive gifts and are counted separately.</p>
      <ul className="divide-y border-y">
        {rows.map(({ entity, receipts, amount }) => {
          const profile = companySlugForEntity(entity);
          return <li key={entity}>
            <details className="group/receipt">
              <summary className={toggle}>
                <CompanyLogo slug={profile ?? entity} name={entityName(entity)} />
                <span className="mr-auto font-semibold">{entityName(entity)}</span>
                <strong>{electionMoney(amount)}</strong>
                <ChevronDown className={arrow} aria-hidden />
              </summary>
              <div className="mb-2 rounded-md bg-[#f7f9fd] px-3">
                <Sources receipts={receipts} />
                {profile && <Link className="home-link inline-flex min-h-9 items-center" href={`/companies/${profile}?tab=money`}>View company profile →</Link>}
              </div>
            </details>
          </li>;
        })}
      </ul>
      <Method />
    </details>
  );
}

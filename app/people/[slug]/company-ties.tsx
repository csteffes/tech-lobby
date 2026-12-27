import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { CompanyLogo } from "@/components/company-logo";
import { CompanyPin } from "@/components/company-priority";
import { Entry } from "@/components/financial-network";
import { correctedChecks, memberSpending } from "@/lib/financial-network";
import { MemberEmployers } from "@/components/employer-giving";
import { SourceLink } from "@/components/ui-bits";
import { employeeSamples, interests } from "@/lib/bill-tie-sources";
import { extraNames } from "@/lib/bill-ties";
import { campaignTiePreview, type memberCompanyTies } from "@/lib/campaign-ties";
import { compareCompanyPriority, priorityCompanySlugs } from "@/lib/company-priority";
import { formatDay, type Legislator } from "@/lib/congress";
import { companySlugForEntity } from "@/lib/evidence";
import { entityName, fec } from "@/lib/fec";
import { electionMoney } from "@/lib/nonprofit-election";
import { ContributionBar, cycle, Donors } from "../campaign-ties";

type Ties = ReturnType<typeof memberCompanyTies>;
const columns = "grid grid-cols-[auto_1fr_auto_auto] items-center gap-x-2 sm:grid-cols-[1.5rem_minmax(10rem,1fr)_6rem_6rem_6rem_1.25rem] sm:gap-x-4 lg:grid-cols-[1.5rem_minmax(12rem,1fr)_minmax(12rem,1fr)_8rem_8rem_8rem_1.25rem]";
const summary = "cursor-pointer list-none [&::-webkit-details-marker]:hidden";
const arrow = "mr-1 size-4 text-muted-foreground transition-transform motion-reduce:transition-none";

function CompanyRow({ tie, peak, member }: { tie: Ties[number]; peak: number; member: Legislator }) {
  const { company, pac, personal, rank, tied } = tie;
  const profile = companySlugForEntity(company.slug);
  const checks = correctedChecks(member, company.slug);
  return (
    <li className="border-b">
      <details className="group/company">
        <summary className={summary + " " + columns + " min-h-14 py-2 hover:text-primary group-open/company:text-primary"}>
          <span className="w-5 text-xs text-muted-foreground" title={tied ? "Tied at " + rank : undefined}>
            {tied && <span aria-hidden>T</span>}
            <span className="sr-only">{tied ? "Tied at rank " : "Rank "}</span>{rank}
          </span>
          <span className="flex min-w-0 items-center gap-2 font-semibold">
            <CompanyLogo slug={company.logo ?? company.slug} name={company.name} />
            <span className="wrap-anywhere">{company.name}</span>
            <CompanyPin slug={company.slug} />
          </span>
          <span className="hidden lg:block"><ContributionBar tie={tie} peak={peak} /></span>
          <span className="hidden text-right sm:block">
            <span className="sr-only">PAC </span>{pac ? electionMoney(pac) : "—"}
          </span>
          <span className="hidden text-right sm:block">
            <span className="sr-only">Executive gifts </span>{personal ? electionMoney(personal) : "—"}
          </span>
          <strong className="text-right"><span className="sr-only">Total </span>{electionMoney(tie.amount)}</strong>
          <ChevronDown aria-hidden className={arrow + " group-open/company:rotate-180"} />
          <span className="col-span-2 col-start-2 mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground sm:hidden">
            {pac > 0 && <span>PAC {electionMoney(pac)}</span>}
            {personal !== 0 && <span>Executive {electionMoney(personal)}</span>}
          </span>
        </summary>
        <div className="mb-3 rounded-md bg-[#f7f9fd] px-3 py-2 sm:ml-10 sm:px-5">
          <Donors tie={tie} />
          {checks.length > 0 && <details className="group/checks border-t">
            <summary className={summary + " flex min-h-10 items-center gap-2 text-xs font-medium text-primary"}>
              How we matched the PAC filings
              <ChevronDown aria-hidden size={14} className="group-open/checks:rotate-180" />
            </summary>
            <p className="text-xs leading-5 text-muted-foreground">
              The PAC reported an older or missing candidate ID. The FEC links the recipient committee to this member.
              These entries are included in the PAC total above.
            </p>
            <div className="divide-y">{checks.map((entry, i) => <Entry key={i} entry={entry} paths={[]} />)}</div>
          </details>}
          <div className="mt-1 flex flex-wrap gap-x-5 border-t pt-1">
            {profile && <Link href={`/companies/${profile}?tab=money`} className="home-link inline-flex min-h-10 items-center">
              {company.name} campaign money →
            </Link>}
            <Link href={`/people?company=${company.slug}`} className="home-link inline-flex min-h-10 items-center">
              Compare recipients →
            </Link>
          </div>
        </div>
      </details>
    </li>
  );
}

// These selected records cover different kinds of funds or partial periods.
// Keep them available as context without adding them to the campaign ranking.
function AdditionalDisclosures({ memberId }: { memberId: string }) {
  const records = [...interests, ...employeeSamples].filter(record => record.member === memberId)
    .sort((a, b) => compareCompanyPriority(a.company, b.company));
  if (!records.length) return null;
  const financial = records.some(record => "url" in record);
  const samples = records.some(record => "sources" in record);
  return (
    <details className="group/context mt-2 border-t" open={records.some(record => priorityCompanySlugs.includes(record.company))}>
      <summary className={summary + " flex min-h-11 items-center justify-between gap-2 font-semibold"}>
        {financial && samples ? "Financial disclosures and employee gifts" :
          financial ? "Personal financial disclosures" : "Selected employee contributions"}
        <ChevronDown aria-hidden className={arrow + " group-open/context:rotate-180"} />
      </summary>
      <p className="text-xs text-muted-foreground">These selected records are separate from the campaign ranking.</p>
      <ul className="mt-2 divide-y">
        {records.map(record => "url" in record ? (
          <li key={record.url + record.company} className="py-2">
            <strong>{extraNames[record.company] ?? entityName(record.company)}</strong>
            <p>{record.text} <SourceLink href={record.url}>House disclosure</SourceLink></p>
          </li>
        ) : (
          <li key={record.company} className="py-2">
            <p>{record.text}</p>
            <div className="flex flex-wrap gap-x-3">
              {record.sources.map((source) => <SourceLink key={source.url} href={source.url}>{source.label}</SourceLink>)}
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}

function OutsideCommittees({ member }: { member: Legislator }) {
  const spending = memberSpending(member);
  if (!spending.length) return null;
  return (
    <details className="group/outside mt-2 border-t">
      <summary className={summary + " flex min-h-11 items-center justify-between gap-3 font-semibold"}>
        Outside spending by company-linked committees
        <ChevronDown aria-hidden size={16} className="group-open/outside:rotate-180" />
      </summary>
      <p className="max-w-3xl text-xs leading-5 text-muted-foreground">
        These committees received company or executive gifts, sometimes through another committee.
        Spending covers the full cycle and may predate those gifts. We can’t trace a particular gift to a race.
        The AI committees shown elsewhere on this page can overlap with this list.
      </p>
      {(["S", "O"] as const).map(side => {
        const rows = spending.filter(row => row.side === side);
        if (!rows.length) return null;
        return <div key={side} className="mt-3">
          <h3 className={"border-b pb-2 font-semibold " + (side === "S" ? "text-primary" : "text-amber-800")}>
            {side === "S" ? "Supporting" : "Opposing"} {member.name}
          </h3>
          <ul className="divide-y">
            {rows.map(({ entry, paths }, i) => (
              <li key={i} className="pb-2">
                <Entry entry={entry} paths={paths} />
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {[...new Set(paths.map(p => p.company))].map(slug => (
                    <Link key={slug} href={"/companies/" + (companySlugForEntity(slug) ?? slug) + "?tab=money#congress-ties"}
                      className="home-link inline-flex items-center gap-1">
                      <CompanyLogo slug={companySlugForEntity(slug) ?? slug} name={entityName(slug)} />{entityName(slug)} →
                    </Link>
                  ))}
                  {paths.some(p => p.donor === "Elon Musk") && <Link href="/companies/spacexsi" className="home-link inline-flex items-center">SpaceXSI · founder ties →</Link>}
                </div>
              </li>
            ))}
          </ul>
        </div>;
      })}
    </details>
  );
}

export function MemberCompanyTies({ member, ties }: { member: Legislator; ties: Ties }) {
  const { visible, rest, hasPins } = campaignTiePreview(ties, 5);
  const cutoffTies = rest.filter((tie) => tie.rank <= 5).length;
  return (
    <section aria-labelledby="company-ties" className="min-w-0 border-t pt-4 text-sm tabular-nums">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="company-ties" className="home-heading scroll-mt-24">Top tech company ties</h2>
        <span className="text-xs text-muted-foreground">{cycle} election cycle</span>
      </div>
      {ties.length ? <>
        <p className="mt-1.5 leading-5 text-muted-foreground">
          {hasPins && "Pinned companies appear first. "}
          Ranks reflect gifts from affiliated PACs and executives who listed the company as their employer.
          {" "}Select a company for records.
        </p>
        <div className={columns + " mt-4 hidden border-b pb-2 text-right text-xs text-muted-foreground sm:grid"} aria-hidden>
          <span className="text-left">Rank</span>
          <span className="text-left">Company</span>
          <span className="hidden lg:block" />
          <span><span className="mr-1.5 inline-block size-2 rounded-xs bg-primary" />PAC</span>
          <span><span className="mr-1.5 inline-block size-2 rounded-xs bg-[#79a5fb]" />Executives</span>
          <span>Total</span>
        </div>
        <ol className="mt-3 border-t sm:mt-0 sm:border-none">
          {visible.map((tie) => <CompanyRow key={tie.company.slug} member={member} tie={tie} peak={ties[0].amount} />)}
        </ol>
        {rest.length > 0 && (
          <details className="group/more">
            <summary className={summary + " flex min-h-11 items-center gap-1 text-[13px] font-semibold text-primary"}>
              <span className="group-open/more:hidden">Show {rest.length} more {rest.length === 1 ? "company" : "companies"}
                {cutoffTies > 0 && ` · ${cutoffTies} tied at ${electionMoney(ties[4].amount)}`}</span>
              <span className="hidden group-open/more:inline">Show fewer companies</span>
              <ChevronDown aria-hidden className="size-4 group-open/more:rotate-180" />
            </summary>
            <ol start={visible.length + 1}>{rest.map((tie) => <CompanyRow key={tie.company.slug} member={member} tie={tie} peak={ties[0].amount} />)}</ol>
          </details>
        )}
        <p className="mt-3 text-xs leading-5 text-muted-foreground">
          FEC records retrieved {formatDay(fec.retrievedAt)}. These totals include adjustments and exclude independent spending.
          {" "}Campaign contributions alone don’t establish personal payments or influence.
        </p>
      </> : (
        <p className="mt-2 leading-5 text-muted-foreground">
          {member.fec.some((id) => /^[HS]/.test(id)) ?
            "No matching PAC or executive contributions in the tech company records we track for this cycle." :
            "We don’t have a House or Senate candidate ID to match this member to FEC records."}
        </p>
      )}
      <OutsideCommittees member={member} />
      <MemberEmployers memberId={member.id} />
      <AdditionalDisclosures memberId={member.id} />
    </section>
  );
}

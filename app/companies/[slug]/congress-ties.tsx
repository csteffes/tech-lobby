import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { CampaignMethod, cycle, MemberRow } from "@/app/people/campaign-ties";
import { ContributionScope, EmployerRanking } from "@/components/employer-giving";
import { FinancialExplorer } from "@/components/financial-network";
import { financialNetwork, networkKey } from "@/lib/financial-network";
import { SourceLink } from "@/components/ui-bits";
import type { profileCampaignTies } from "@/lib/company-profile";
import { legislatorById } from "@/lib/congress";
import { electionMoney } from "@/lib/nonprofit-election";

type Campaign = NonNullable<ReturnType<typeof profileCampaignTies>>;

function OtherDisclosures({ records }: { records: Campaign["disclosures"] }) {
  if (!records.length) return null;
  return (
    <details className="group/records mt-2 border-t">
      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 font-semibold">
        Other financial disclosures
        <ChevronDown size={16} aria-hidden className="group-open/records:rotate-180" />
      </summary>
      <p className="text-xs text-muted-foreground">These selected records are separate from the campaign ranking.</p>
      <ul className="divide-y">
        {records.map((record) => {
          const member = legislatorById(record.member);
          return (
            <li key={record.sources[0].url} className="py-2">
              <p>{record.text}</p>
              <div className="flex flex-wrap items-center gap-x-4 text-xs">
                {record.sources.map((source) => <SourceLink key={source.url} href={source.url}>{source.label}</SourceLink>)}
                {member && <Link className="home-link" href={`/people/${member.slug}`}>{member.name} →</Link>}
              </div>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

export function CongressTies({ campaign }: { campaign: Campaign }) {
  const { entity, rows, disclosures, employerCount } = campaign;
  const key = networkKey(entity?.slug ?? campaign.slug);
  const extra = rows.length - 5;
  const recipients = rows.map((row, index) => (
    <MemberRow key={row.member.id} row={row} peak={rows[0].selected.amount} compare={false}
      tied={row.rank === rows[index - 1]?.rank || row.rank === rows[index + 1]?.rank} />
  ));
  return (
    <section className="min-w-0 text-sm tabular-nums not-first:border-t not-first:pt-4" aria-labelledby="congress-ties">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="congress-ties" className="scroll-mt-24 font-heading text-lg font-semibold tracking-tight">
          {key ? "Financial network" : "Congressional campaign ties"}
        </h2>
        <span className="text-xs text-muted-foreground">{cycle} election cycle · independent of lobbying filters</span>
      </div>
      {key && <FinancialExplorer key={key} data={financialNetwork(key)} />}
      {entity && rows.length ? <details className="group/combined border-t">
        <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 font-semibold">
          {entity.fec.length ? "Campaign contributions · PAC and executive breakdown" : "Executive contributions and sources"}
          <ChevronDown size={16} aria-hidden className="group-open/combined:rotate-180" />
        </summary>
        <p className="mt-1 mb-3 leading-5 text-muted-foreground">
          <ContributionScope entity={entity.slug} hasPac={!!entity.fec.length} />
          {" "}Select a member to see the FEC records.
        </p>
        <ol className="divide-y border-y">{recipients.slice(0, 5)}</ol>
        {extra > 0 && (
          <details className="group/more">
            <summary className="home-link flex min-h-11 cursor-pointer items-center gap-1">
              <span className="group-open/more:hidden">Show {extra} more tied at {electionMoney(rows[4].selected.amount)}</span>
              <span className="hidden group-open/more:inline">Show only the top five</span>
              <ChevronDown size={15} aria-hidden className="group-open/more:rotate-180" />
            </summary>
            <ol start={6} className="divide-y border-y">{recipients.slice(5)}</ol>
          </details>
        )}
        <CampaignMethod />
      </details> : key || employerCount ? null : (
        <p className="mt-1 leading-5 text-muted-foreground">
          {entity
            ? "We found no matching contributions to sitting members’ campaigns in the PAC and executive records we track for this cycle."
            : "We don’t have recipient-level PAC or executive contribution records for this company."}
        </p>
      )}
      {entity && <EmployerRanking entity={entity.slug} secondary={!!rows.length} />}
      {entity?.slug === "spacex" && <>
        <Link href="/companies/spacexsi" className="home-link flex min-h-11 items-center gap-2 border-t font-semibold">
          Explore SpaceXSI’s financial network →
        </Link>
        <EmployerRanking entity="xai" secondary />
      </>}
      <OtherDisclosures records={disclosures} />
    </section>
  );
}

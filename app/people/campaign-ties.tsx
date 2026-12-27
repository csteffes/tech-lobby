import Link from "next/link";
import { ArrowUpRight, ChevronDown, Pin, X } from "lucide-react";
import { CompanyLogo } from "@/components/company-logo";
import { Portrait } from "@/components/dashboard";
import { ContributionScope, EmployerRanking } from "@/components/employer-giving";
import { FilterSelect } from "@/components/filter-select";
import { PartyMark } from "@/components/party-mark";
import { campaignCompanies, campaignRecipients, campaignTiePreview, type CompanyTie } from "@/lib/campaign-ties";
import { priorityCompanySlugs } from "@/lib/company-priority";
import { formatDay, seatLabel } from "@/lib/congress";
import { employerRecipients } from "@/lib/employer-campaigns";
import { employerName, entityName, fec, independentForCandidate } from "@/lib/fec";
import { electionMoney } from "@/lib/nonprofit-election";
import { withQuery } from "@/lib/query";

export type CampaignQuery = { company?: string; ties?: string };
type Recipient = ReturnType<typeof campaignRecipients>[number];
const featured = priorityCompanySlugs.filter(slug => campaignCompanies.some(company => company.slug === slug));
export const cycle = `${fec.cycle - 1}–${String(fec.cycle).slice(-2)}`;
const heading = "font-heading text-base font-bold";
const disclosure = "flex min-h-11 cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden";
const chevron = "mr-1 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none";

function companyLabel(slug: string) {
  return slug === "nvidia" ? "NVIDIA" : entityName(slug);
}

export function CompanyPin({ slug }: { slug: string }) {
  if (!featured.includes(slug)) return null;
  return (
    <span className="shrink-0 text-primary" title="Pinned by Lobbied">
      <Pin size={13} aria-hidden /><span className="sr-only">Pinned by Lobbied</span>
    </span>
  );
}

function Evidence({ url, amount, label }: { url: string; amount: number; label: string }) {
  return (
    <a href={url} target="_blank" rel="noreferrer" aria-label={`${label} · ${electionMoney(amount)} · FEC records`}
      className="inline-flex min-h-9 shrink-0 items-center gap-1 font-semibold text-primary underline-offset-2 hover:underline">
      {electionMoney(amount)} <ArrowUpRight size={13} aria-hidden />
    </a>
  );
}

export function Donors({ tie }: { tie: CompanyTie }) {
  return (
    <ul className="divide-y text-sm">
      {tie.gifts.map((gift, i) => (
        <li key={i} className="flex items-start justify-between gap-3 py-2">
          <div className="min-w-0">
            <p className="font-semibold">{gift.donor}</p>
            <p className="text-xs leading-5 text-muted-foreground">
              {gift.amount < 0 ? "Adjustment" : gift.kind === "Personal" ? "Personal contribution" : "PAC contributions"}
              {gift.date && ` · ${gift.kind === "PAC" ? "Latest " : ""}${formatDay(gift.date)}`}
            </p>
            <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground wrap-anywhere">{gift.detail}</p>
          </div>
          <Evidence url={gift.source} amount={gift.amount} label={gift.donor} />
        </li>
      ))}
    </ul>
  );
}

function PacFunders({ slug, upstream = false }: { slug: string; upstream?: boolean }) {
  const funders = fec.superPacReceipts.filter((r) => r.committee === slug && r.amount > 0)
    .sort((a, b) => b.amount - a.amount).slice(0, 3);
  if (!funders.length) return null;
  return (
    <div className="text-xs">
      <p className="text-muted-foreground">Largest tracked funders of {entityName(slug)} · full cycle</p>
      {funders.map((r) => (
        <div key={r.contributor}>
          <div className="flex items-center justify-between gap-2">
            <span>{r.fromEntity ? <Link className="text-primary hover:underline" href={"/money/" + r.fromEntity}>{r.contributor} →</Link> : r.contributor}
              {r.kind === "individual" && r.employer && ` · employer listed as ${employerName(r.employer)}`}
            </span>
            <Evidence url={r.sourceUrl} amount={r.amount} label={r.contributor} />
          </div>
          {!upstream && r.kind === "tracked-committee" && r.fromEntity && (
            <div className="mb-2 border-l-2 border-primary/20 pl-3">
              <PacFunders slug={r.fromEntity} upstream />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function OutsideSpending({ member }: Pick<Recipient, "member">) {
  const spending = member.fec.flatMap(independentForCandidate);
  if (!spending.length) return null;
  return (
    <details className="group/outside mt-3 border-t text-sm">
      <summary className={disclosure + " font-semibold"}>
        Independent spending in this member’s races
        <ChevronDown size={15} className={chevron + " group-open/outside:rotate-180"} aria-hidden />
      </summary>
      <p className="text-xs leading-5 text-muted-foreground">
        Super PACs spent this money independently. The campaign didn’t receive it.
        The records don’t say which donor funded a particular ad.
      </p>
      {spending.map((item) => (
        <div key={item.committeeId + item.candidateId + item.side} className="mt-2">
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <Link className="font-semibold hover:underline" href={"/money/" + item.committee}>
              {entityName(item.committee)} · {item.side === "support" ? "In support" : "In opposition"}
            </Link>
            <Evidence url={item.sourceUrl} amount={item.amount} label={entityName(item.committee)} />
          </div>
          <PacFunders slug={item.committee} />
        </div>
      ))}
    </details>
  );
}

export function ContributionBar({ tie, peak }: { tie: Recipient["selected"]; peak: number }) {
  const pac = Math.max(0, Math.min(tie.pac, tie.amount));
  return (
    <span aria-hidden className="flex h-1.5 overflow-hidden rounded-xs bg-primary/10">
      <span className="bg-primary" style={{ width: (pac / peak * 100) + "%" }} />
      <span className="bg-[#79a5fb]" style={{ width: ((tie.amount - pac) / peak * 100) + "%" }} />
    </span>
  );
}

export function MemberRow({ row, peak, tied, compare = true }: {
  row: Recipient; peak: number; tied: boolean; compare?: boolean;
}) {
  const { member, selected, others, rank } = row;
  const { pac, personal } = selected;
  return (
    <li>
      <details name={compare ? "campaign-recipient" : undefined} className="group/member">
        <summary className={disclosure + " min-h-14 py-2 text-sm hover:text-primary group-open/member:text-primary sm:gap-4"}>
          <span className="w-4 text-xs text-muted-foreground" title={tied ? "Tied for rank " + rank : undefined}>
            {tied && <><span aria-hidden>T</span><span className="sr-only">Tied at </span></>}{rank}
          </span>
          <Portrait id={member.id} name={member.name} />
          <span className="min-w-0 flex-1 font-semibold">
            <span className="flex items-center gap-1.5"><PartyMark party={member.party} />{member.name}</span>
            <span className="block pt-0.5 text-xs font-normal text-muted-foreground">{seatLabel(member)}</span>
          </span>
          <span className="hidden w-[34%] sm:block">
            <span className="mb-1.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
              {pac > 0 && <span><span aria-hidden className="mr-1 inline-block size-2 rounded-sm bg-primary" />PAC {electionMoney(pac)}</span>}
              {personal !== 0 && <span><span aria-hidden className="mr-1 inline-block size-2 rounded-sm bg-[#79a5fb]" />Executive {electionMoney(personal)}</span>}
            </span>
            <ContributionBar tie={selected} peak={peak} />
          </span>
          <strong className="shrink-0 text-right sm:w-24">{electionMoney(selected.amount)}</strong>
          <ChevronDown size={16} aria-hidden className={chevron + " group-open/member:rotate-180"} />
        </summary>
        <div className={compare ? "mb-3 rounded-lg bg-[#f7f9fd] p-4 sm:p-6" : "mb-3 rounded-md bg-[#f7f9fd] px-3 py-2 sm:ml-8 sm:px-5"}>
          <div className={compare ? "grid gap-5 md:grid-cols-2 md:gap-10" : undefined}>
            <div>
              {compare && <h4 className={heading}>Who gave to the campaign?</h4>}
              <Donors tie={selected} />
              <Link href={"/people/" + member.slug} className="home-link inline-flex min-h-9 items-center"
                aria-label={`View member profile for ${member.name}`}>
                View member profile →
              </Link>
            </div>
            {compare && <div>
              <h4 className={heading}>Other company ties</h4>
              {!others.length && <p className="mt-2 text-sm text-muted-foreground">No other company matches in these records.</p>}
              {campaignTiePreview(others).visible.map((tie) => (
                <details key={tie.company.slug} className="group/tie border-b last:border-0">
                  <summary className={disclosure + " text-sm hover:text-primary"}>
                    <CompanyLogo slug={tie.company.logo ?? tie.company.slug} name={tie.company.name} />
                    <span className="font-medium">{companyLabel(tie.company.slug)}</span>
                    <CompanyPin slug={tie.company.slug} />
                    <strong className="ml-auto">{electionMoney(tie.amount)}</strong>
                    <ChevronDown size={14} aria-hidden className={chevron + " group-open/tie:rotate-180"} />
                  </summary>
                  <Donors tie={tie} />
                </details>
              ))}
            </div>}
          </div>
          {compare && <OutsideSpending member={member} />}
        </div>
      </details>
    </li>
  );
}

export function CampaignMethod() {
  return (
    <details className="group/method text-xs leading-5 text-muted-foreground">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-1 py-2">
        These are campaign contributions. They don’t establish personal payments or political influence.
        <span className="inline-flex items-center gap-1 font-medium text-primary">How we rank <ChevronDown size={13} className="group-open/method:rotate-180" /></span>
      </summary>
      <p className="max-w-3xl">We match sitting members by FEC candidate ID across House and Senate campaigns. For each company, we add its affiliated PAC’s reported contributions and personal gifts from tracked executives whose filings list that employer. We include negative adjustments. Ties share a rank and appear alphabetically by surname.</p>
      <p className="mt-2 max-w-3xl">We show individual giving by reported employer separately because it can include the same executive gifts. We exclude party committees, lobbying fees and independent spending from this ranking. FEC records retrieved {formatDay(fec.retrievedAt)}. <Link href="/money" className="text-primary">Explore campaign money →</Link></p>
    </details>
  );
}

export async function CampaignTies({ searchParams }: { searchParams: Promise<CampaignQuery> }) {
  const query = await searchParams;
  const selected = query.company === "spacexsi" ? "xai" : query.company;
  const company = campaignCompanies.find((e) => e.slug === selected);
  const employer = company && employerRecipients(company.slug);
  const matches = company ? campaignRecipients(company.slug) : [];
  const expanded = query.ties === "all";
  const hasReceipts = !!(employer?.count || employer?.other.length);
  const description = !matches.length && hasReceipts ? "Personal contributions"
    : matches.length >= 5 ? (expanded ? "Top five and ties" : "Top five campaigns")
    : `${matches.length} matching campaign${matches.length === 1 ? "" : "s"}`;
  const prompt = { value: "", label: "More companies", href: "/people" };
  const options = campaignCompanies.filter(e => !featured.includes(e.slug))
    .map(e => ({ value: e.slug, label: e.name, href: withQuery("/people", { company: e.slug === "xai" ? "spacexsi" : e.slug }) }));
  return (
    <section className="border-y py-4" aria-label="Campaign ties by company">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-xl font-bold">Campaign ties by company</h2>
          <p className="mt-1 text-[13px] text-muted-foreground">Top campaign recipients · {cycle} election cycle</p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="grid w-full grid-cols-[1fr_1fr_1.15fr] gap-1.5 sm:flex sm:w-auto sm:gap-2">
            {featured.map((slug) => (
              <Link key={slug} href={withQuery("/people", { company: slug })} scroll={false} prefetch={false}
                aria-current={slug === company?.slug ? "true" : undefined}
                className="inline-flex min-h-11 items-center justify-center gap-1 rounded-md border text-xs font-medium hover:border-primary aria-current:border-primary aria-current:bg-primary/5 aria-current:text-primary sm:min-h-10 sm:gap-1.5 sm:pr-3 sm:pl-1.5 sm:text-sm">
                <CompanyLogo slug={slug} name={entityName(slug)} className="size-5 sm:size-7" />
                {companyLabel(slug)}
              </Link>
            ))}
          </div>
          <div className="min-w-0 grow">
            <FilterSelect label="More companies" compact value={company && !featured.includes(company.slug) ? company.slug : ""}
              options={[prompt, ...options]} />
          </div>
          {company && <Link href="/people" aria-label="Close company ranking" scroll={false} className="grid size-10 place-items-center rounded-md hover:bg-muted"><X size={17} /></Link>}
        </div>
      </div>
      {company && (
        <div key={company.slug} className="mt-5 border-t pt-4" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-heading flex items-center gap-2 text-lg font-bold">
              <CompanyLogo slug={company.logo ?? company.slug} name={company.name} />
              {companyLabel(company.slug)} · {description}
            </h3>
            {company.slug === "xai"
              ? <Link href="/companies/spacex?tab=money#spacexsi" className="home-link">SpaceX and SpaceXSI →</Link>
              : <Link href={`/companies/${company.logo ?? company.slug}?tab=money`} className="home-link">Company profile →</Link>}
          </div>
          {matches.length ? <>
            <p className="mt-1 mb-3 text-sm leading-6 text-muted-foreground">
              <ContributionScope entity={company.slug} hasPac={!!company.fec.length} />
              {" "}Select a member to see the donors and compare other company ties.
            </p>
            <ol className="divide-y border-y">
              {matches.slice(0, expanded ? undefined : 5).map((row, i) => (
                <MemberRow key={row.member.id} row={row} peak={matches[0].selected.amount}
                  tied={matches[i - 1]?.rank === row.rank || matches[i + 1]?.rank === row.rank} />
              ))}
            </ol>
            {matches.length > 5 && <Link className="home-link inline-flex min-h-10 items-center" scroll={false} prefetch={false}
              href={withQuery("/people", { company: company.slug, ties: expanded ? undefined : "all" })}>
              {expanded ? "Show only five" : `Show ${matches.length - 5} more tied at ${electionMoney(matches[4].selected.amount)}`}
            </Link>}
            <CampaignMethod />
          </> : !hasReceipts && <p className="mt-2 text-sm">No matching contributions to sitting members’ campaigns in this dataset. Other forms of political spending may exist.</p>}
          <EmployerRanking entity={company.slug} secondary={!!matches.length} />
        </div>
      )}
    </section>
  );
}

import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OpenRecord } from "@/components/open-record";
import { SourceLink } from "@/components/ui-bits";
import { electionPac } from "@/lib/nonprofit-election";
import { NonprofitElection } from "@/components/nonprofit-election";
import { EmployeeGiving, Funding } from "@/components/nonprofit-funding";
import { Lobbying } from "@/components/nonprofit-lobbying";
import { LoadingState } from "@/components/loading-state";
import { NonprofitPeriod, RecordTools } from "@/components/nonprofit-navigation";
import { formatDay } from "@/lib/congress";
import { giftsReviewedAt } from "@/lib/nonprofit-gifts";
import { nonprofitLobbyingCoverage } from "@/lib/nonprofit-lobbying";
import { nonprofitBySlug, nonprofitHref, nonprofits, reportYear, type NonprofitQuery } from "@/lib/nonprofits";
import { nonprofitRecords, quarterName } from "@/lib/nonprofit-records";
import { companyBySlug } from "@/lib/snapshot";

type Props = { params: Promise<{ slug: string }>; searchParams: NonprofitQuery };

export function generateStaticParams() {
  return nonprofits.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props) {
  const org = nonprofitBySlug((await params).slug);
  if (!org) notFound();
  return {
    title: org.name + " · Nonprofit funding · Lobbied",
    description: "Funding disclosures, federal lobbying and political activity for " + org.name + ".",
  };
}

export default function Profile(props: Props) {
  return (
    <Suspense fallback={<LoadingState label="Loading nonprofit profile…" />}>
      <ProfileContent {...props} />
    </Suspense>
  );
}

async function ProfileContent({ params, searchParams }: Props) {
  const { slug } = await params;
  const org = nonprofitBySlug(slug);
  if (!org) notFound();
  const year = reportYear((await searchParams).year);
  const records = nonprofitRecords(slug, year);
  const coverage = nonprofitLobbyingCoverage(slug);
  const firmPacs = [...new Set([...records.ai, ...records.other].map((row) => row.firmSlug))]
    .flatMap((firm) => firm && electionPac(firm) || []);
  return (
    <main className="page-shell gap-6">
      <OpenRecord />
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <Link href="/research" className="home-link">Research</Link>
        <span aria-hidden="true">/</span>
        <Link href={nonprofitHref(undefined, year)} className="home-link">Nonprofit funding</Link>
      </nav>
      <div className="space-y-3">
        <h1 className="font-heading text-[2rem] leading-[1.05] font-extrabold sm:text-[2.75rem]">{org.name}</h1>
        {slug === "code-org" && (
          <p className="text-sm text-muted-foreground">
            Code.org now operates as <SourceLink href="https://code.org/en-US/codeai">CodeAI</SourceLink>. Earlier disclosures use the original name.
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <NonprofitPeriod slug={slug} year={year} />
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <a href="#lobbying" className="home-link md:hidden">AI lobbying ↓</a>
            <a href="#election" className="home-link">Campaign records ↓</a>
            {companyBySlug(slug) && (
              <Link className="home-link" href={"/companies/" + slug + "?window=all&chamber=any"}>Lobbying trends →</Link>
            )}
          </div>
        </div>
      </div>
      <aside className="border-l-2 border-primary bg-primary/5 px-4 py-3 text-sm leading-6">
        <strong>What the sources show</strong>
        {slug === "public-first-action" ? (
          <span className="ml-2">
            <SourceLink href="https://www.anthropic.com/news/donation-public-first-action">Anthropic says</SourceLink> both its donations were restricted to public education and policy work and could not be used to influence candidate elections.
            The committee receipts below do not identify the original source of those funds.
          </span>
        ) : (
          <span className="ml-2">No source links a specific gift to these lobbying or campaign records. Outside fees may already be included in the client’s expenses.</span>
        )}
      </aside>
      <div key={year ?? "all"} className="grid items-start gap-8 md:grid-cols-2 lg:gap-14">
        <Funding {...records} />
        <Lobbying {...records} />
      </div>
      <NonprofitElection slug={slug} />
      {firmPacs.length > 0 && (
        <section className="space-y-2 text-sm">
          <h3 className="font-semibold">Outside firms’ PAC records</h3>
          <p className="max-w-3xl text-muted-foreground">
            These PACs are associated with firms that represented {org.name}. Their campaign payments are separate from the nonprofit’s spending.
          </p>
          {firmPacs.map((pac) => (
            <Link key={pac.slug} href={"/firms/" + pac.slug + "#election"} className="home-link block">
              {pac.name} · 2025–26 contributions →
            </Link>
          ))}
        </section>
      )}
      <section className="space-y-3 border-t pt-5 text-sm leading-6">
        <h2 className="home-heading">Coverage and sources</h2>
        <p className="max-w-3xl text-muted-foreground">
          Funding disclosures reviewed {formatDay(giftsReviewedAt)}. Federal lobbying records checked {formatDay(coverage.checkedAt)}
          {" "}through {quarterName(coverage.throughPeriod)}.
          {coverage.partialPeriod && " " + quarterName(coverage.partialPeriod) + " is incomplete."}
          Names in lobbying reports may refer to members or their offices. We leave ambiguous names unlinked.
          {coverage.searchUrls.length > 0 && (
            <span className="mt-1 flex flex-wrap gap-x-3">
              {coverage.searchUrls.map((url) => {
                const query = new URL(url).searchParams;
                return <SourceLink key={url} href={url}>{query.get("client_name")} · {query.get("filing_year")} LDA records ↗</SourceLink>;
              })}
            </span>
          )}
        </p>
        {coverage.gaps.length > 0 && (
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">{coverage.gaps.map((gap) => <li key={gap}>{gap}</li>)}</ul>
        )}
        <EmployeeGiving />
        <RecordTools name={org.name} />
      </section>
    </main>
  );
}

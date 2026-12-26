import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { LoadingState } from "@/components/loading-state";
import { NonprofitPeriod, RecordTools } from "@/components/nonprofit-navigation";
import { SelectedFunders } from "@/components/selected-funders";
import { PageHeading } from "@/components/ui-bits";
import { nonprofitHref, nonprofits, reportYear, type NonprofitQuery } from "@/lib/nonprofits";
import { nonprofitRecords, quarterName } from "@/lib/nonprofit-records";
import { giftsReviewedAt } from "@/lib/nonprofit-gifts";
import { formatDay } from "@/lib/congress";

export const metadata = {
  title: "Nonprofit funding · Lobbied",
  description: "Explore tech funding of nonprofits, federal lobbying and documented connections with political committees.",
};

export default function NonprofitDirectory({ searchParams }: { searchParams: NonprofitQuery }) {
  return (
    <Suspense fallback={<LoadingState label="Loading nonprofit records…" />}>
      <Directory searchParams={searchParams} />
    </Suspense>
  );
}

async function Directory({ searchParams }: { searchParams: NonprofitQuery }) {
  const year = reportYear((await searchParams).year);
  return (
    <main className="page-shell gap-6">
      <Link href="/research" className="home-link self-start">← Research</Link>
      <PageHeading title="Nonprofit funding">
        See who funds each group and explore its lobbying and political activity.
        Each profile links to the original records.{" "}
        <Link className="home-link" href="/network#funding">Follow the money →</Link>
      </PageHeading>
      <section aria-label="Nonprofit profiles">
        <NonprofitPeriod year={year} />
        <div className="mt-3 hidden grid-cols-[1fr_1.14fr_.82fr_1.25rem] gap-6 border-t py-3 text-sm font-medium text-muted-foreground md:grid">
          <span>Nonprofit</span><span>Selected funders</span><span>AI lobbying reports</span>
        </div>
        <ul className="divide-y border-y">
          {nonprofits.map(({ slug, name }) => {
            const { current, history, undated, ai, other } = nonprofitRecords(slug, year);
            const selected = current.length ? current : [...history, ...undated];
            const context = [
              history.length > 0 && "Earlier gifts",
              undated.some((g) => g.periodLabel) && "Multiyear support",
              undated.some((g) => !g.periodLabel) && "Undated support",
            ].filter(Boolean).join(" · ");
            return (
              <li key={slug}>
                <Link href={nonprofitHref(slug, year)} className="group grid grid-cols-[1fr_1.25rem] items-center gap-x-6 gap-y-2 py-5 hover:bg-muted/50 md:grid-cols-[1fr_1.14fr_.82fr_1.25rem]">
                  <h2 className="font-heading text-lg leading-6 font-bold text-primary group-hover:underline">{name}</h2>
                  <span className="col-span-2 min-w-0 text-sm md:col-span-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-medium md:sr-only">Funders<span aria-hidden="true"> ·</span> </span>
                      <SelectedFunders gifts={selected} />
                    </span>
                    {!current.length && context && <span className="mt-1 block text-xs text-muted-foreground">{context}</span>}
                  </span>
                  <span className="col-span-2 text-sm md:col-span-1">
                    <span className="font-medium md:hidden">AI lobbying · </span>
                    {ai.length ? (
                      <>{ai.length} {ai.length === 1 ? "report" : "reports"}
                        <span className="text-muted-foreground md:block md:text-xs"><span className="md:hidden"> · </span>Latest {quarterName(ai[0].periodId)}</span></>
                    ) : other.length ? "Other issues only" : "No matched report"}
                  </span>
                  <ArrowRight aria-hidden="true" size={18} className="col-start-2 row-start-1 text-primary md:col-start-4" />
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
      <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
        Funding sources reviewed {formatDay(giftsReviewedAt)}. Coverage is selective.
        A missing report does not rule out lobbying. Campaign records use the 2025–26 election cycle.
      </p>
      <RecordTools name="Nonprofit funding" />
    </main>
  );
}

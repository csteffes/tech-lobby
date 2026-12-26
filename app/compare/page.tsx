import { Suspense } from "react";
import type { Metadata } from "next";
import { CompareBoard } from "@/components/compare-board";
import { LoadingState } from "@/components/loading-state";
import { PageHeading } from "@/components/ui-bits";
import { companySlugForEntity, evidence, issues, orgHref, positionedOrgs } from "@/lib/evidence";

const title = "Where AI companies disagree · Lobbied";
const description = "Compare AI policy positions by question or organization. Read the statements, signed letters, testimony and reporting behind each comparison.";
const images = [{ url: "/opengraph-image.jpg", width: 1200, height: 630, alt: "Lobbied and the U.S. Capitol dome" }];

export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, images, siteName: "Lobbied", type: "website" },
  twitter: { title, description, images, card: "summary_large_image" },
};

export default function ComparePage() {
  const orgs = positionedOrgs().map((org) => ({
    ...org,
    logo: companySlugForEntity(org.slug) ?? org.slug,
    href: orgHref(org.slug),
    company: evidence.entities.some((e) => e.slug === org.slug && e.type === "company"),
  }));

  return (
    <main className="page-shell gap-5 sm:gap-6">
      <PageHeading title="Where AI companies disagree">
        Compare what companies, investors and advocacy groups want from policymakers.
        Read their statements and track changes over time.
      </PageHeading>
      <Suspense fallback={<LoadingState label="Loading comparison…" />}>
        <CompareBoard orgs={orgs} issues={issues} positions={evidence.positions.filter((p) => p.stance !== "no-position")} />
      </Suspense>
      <section className="max-w-3xl space-y-1.5 text-[13px] leading-5 text-muted-foreground">
        <h2 className="font-semibold text-foreground">How to read the comparison</h2>
        <p>
          Each row shows the latest documented position on that question. A dash means we found
          no position in the sources reviewed. Trade group membership alone doesn’t establish a position.
        </p>
        <p>
          Differences include conditional or mixed positions. A direct disagreement requires support and
          opposition on the same proposal. Common ground means the positions point in the same direction,
          though the reasons can differ.
        </p>
        <p>
          Dates show when we can document a position. Sources include statements, signed letters,
          testimony and reporting. Open the quotes and history to read excerpts and earlier statements.
        </p>
      </section>
    </main>
  );
}

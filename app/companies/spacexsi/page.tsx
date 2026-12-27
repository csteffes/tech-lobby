import Link from "next/link";
import { CompanyLogo } from "@/components/company-logo";
import { EmployerRanking } from "@/components/employer-giving";
import { FinancialExplorer } from "@/components/financial-network";
import { PageHeading, SourceLink } from "@/components/ui-bits";
import { financialNetwork } from "@/lib/financial-network";

export const metadata = {
  title: "SpaceXSI · Financial network · Lobbied",
  description: "Explore campaign gifts, SpaceX PAC contributions and committees linked to Elon Musk’s personal giving.",
};

export default function SpaceXSI() {
  const network = financialNetwork("xai");
  return (
    <main className="page-shell gap-6 [overflow-wrap:anywhere]">
      <Link className="home-link" href="/people?company=spacexsi">← Congress</Link>
      <PageHeading title={<span className="flex items-center gap-3"><CompanyLogo slug="spacex" name="SpaceXSI" size="lg" />SpaceXSI</span>}>
        <SourceLink href="https://media.x.ai/v1/website/public-summary-of-training-content-for-grok-121626-c15c42d5.pdf#page=1">Formerly xAI</SourceLink>.
        {" "}SpaceX acquired xAI on <SourceLink href={network.parent!.source}>February 2, 2026</SourceLink>.
        {" "}Explore the parent PAC, founder Elon Musk’s personal gifts and independent spending separately.
      </PageHeading>
      <section className="min-w-0 border-t pt-4 text-sm" aria-labelledby="congress-ties">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="home-heading scroll-mt-24" id="congress-ties">Financial network</h2>
          <span className="text-xs text-muted-foreground">2025–26 election cycle</span>
        </div>
        <FinancialExplorer data={network} />
        <EmployerRanking entity="xai" secondary />
      </section>
      <Link className="home-link border-t pt-4" href="/companies/spacex?tab=money#congress-ties">Explore SpaceX’s full election cycle →</Link>
    </main>
  );
}

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CompanyLogo } from "@/components/company-logo";
import { priorityCompanies } from "@/lib/company-priority";
import { companySlugForEntity } from "@/lib/evidence";
import { fec, type FecData } from "@/lib/fec";
import { formatMoney, formatRankedMoney } from "@/lib/format";

function Figure({ value }: { value?: number }) {
  return value == null
    ? <span className="block text-sm leading-6 sm:leading-7">No match</span>
    : <span className="block text-base font-semibold text-foreground tabular-nums sm:text-lg" title={formatMoney(value)}>{formatRankedMoney(value)}</span>;
}

export function moneyHref(slug: string) {
  return `/companies/${companySlugForEntity(slug) ?? slug}?tab=money`;
}

export function FeaturedCompanies({ pacTotals, data = fec }: { pacTotals: ReadonlyMap<string, number>; data?: FecData }) {
  return (
    <section aria-labelledby="featured-companies" className="space-y-2">
      <h2 id="featured-companies" className="font-heading text-lg font-bold">Featured companies</h2>
      <div className="grid divide-y border-y md:grid-cols-3 md:divide-x md:divide-y-0">
        {priorityCompanies.map(({ slug, name }) => {
          const personal = data.employeeGifts[slug]?.amount;
          const pac = pacTotals.get(slug);
          return (
            <Link key={slug} href={moneyHref(slug)}
              className="group grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1 py-3 hover:bg-muted/40 md:block md:px-3 lg:px-4 md:first:pl-0 md:last:pr-0">
              <span className="flex items-center gap-2 font-semibold group-hover:text-primary">
                <CompanyLogo slug={slug} name={name} size="md" />
                {name}
                <ArrowRight size={16} className="ml-auto text-primary" aria-hidden />
              </span>
              <span className="col-span-2 grid grid-cols-[minmax(0,1fr)_minmax(6.75rem,1fr)] gap-2 text-xs text-muted-foreground sm:col-span-1 sm:min-w-72 md:mt-2 md:min-w-0">
                <span>Personal gifts<Figure value={personal} /></span>
                <span>PAC to candidates<Figure value={pac} /></span>
              </span>
            </Link>
          );
        })}
      </div>
      <p className="text-xs leading-5 text-muted-foreground">
        Personal gifts are grouped by reported employer. PAC gifts come from affiliated committees. “No match” means we found no record for that category this cycle.
      </p>
    </section>
  );
}

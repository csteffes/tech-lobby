import Link from "next/link";
import { Pin } from "lucide-react";
import { CompanyLogo } from "@/components/company-logo";
import { priorityCompanies, priorityCompanySlugs } from "@/lib/company-priority";
import type { DirectoryParams } from "@/lib/directory";
import { withQuery } from "@/lib/query";

type FeaturedCompany = {
  slug: string;
  name: string;
  detail: string;
  title?: string;
} & ({ href: string } | { selected: boolean; onSelect: () => void });

/** Editorial shortcuts sit outside the ranked tables and graph. */
export function FeaturedCompanyStrip({ caption, companies }: {
  caption: string;
  companies: FeaturedCompany[];
}) {
  if (!companies.length) return null;
  const style = "grid min-w-0 grid-cols-[auto_auto] items-center justify-center gap-x-1 rounded-md py-2 text-left hover:bg-secondary hover:text-primary aria-pressed:bg-primary/10 aria-pressed:text-primary sm:gap-x-2";
  return (
    <div role="group" aria-label={`Featured companies · ${caption}`}
      className="mt-3 rounded-lg border bg-secondary/40 p-1 sm:flex sm:items-center sm:gap-2 sm:pl-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 px-1.5 pt-1 text-xs sm:block sm:shrink-0 sm:px-0 sm:pt-0">
        <span className="font-semibold sm:text-sm">Featured companies</span>
        <span className="text-muted-foreground sm:block">{caption}</span>
      </div>
      <div className="grid min-w-0 flex-1 auto-cols-fr grid-flow-col gap-0.5">
        {companies.map(company => {
          const content = <>
            <CompanyLogo slug={company.slug} name={company.name} className="size-5 min-[400px]:size-6 sm:row-span-2 sm:size-8" />
            <span className="text-xs font-semibold min-[400px]:text-sm">{company.name}</span>
            <span className="col-span-2 text-center text-xs text-muted-foreground tabular-nums sm:col-span-1 sm:text-left">{company.detail}</span>
          </>;
          return "href" in company
            ? <Link key={company.slug} href={company.href} title={company.title} className={style}>{content}</Link>
            : <button key={company.slug} type="button" aria-pressed={company.selected} onClick={company.onSelect}
                className={style}>{content}</button>;
        })}
      </div>
    </div>
  );
}

export function CompanyPin({ slug }: { slug: string }) {
  if (!priorityCompanySlugs.includes(slug)) return null;
  return (
    <span className="inline-flex shrink-0 align-middle text-primary" title="Pinned by Lobbied">
      <Pin size={13} aria-hidden /><span className="sr-only">Pinned by Lobbied</span>
    </span>
  );
}

export function CompanyFilters({ selected, onChange }: {
  selected: readonly string[];
  onChange: (slugs: string[]) => void;
}) {
  return (
    <div role="group" aria-label="Filter by company" className="grid grid-cols-[1fr_auto] items-center gap-x-3 sm:flex">
      <span className="text-[13px] font-medium text-muted-foreground">Filter by company</span>
      <div className="col-span-2 row-start-2 flex gap-1.5 sm:gap-2">
        {priorityCompanies.map(({ slug, name }) => {
          const active = selected.includes(slug);
          return (
            <button type="button" key={slug} aria-pressed={active}
              onClick={() => onChange(active ? selected.filter(s => s !== slug) : [...selected, slug])}
              className="inline-flex min-h-10 flex-auto items-center justify-center gap-1 rounded-md border px-1 text-xs font-medium hover:border-primary hover:text-primary aria-pressed:border-primary aria-pressed:bg-primary/5 aria-pressed:text-primary sm:flex-none sm:gap-1.5 sm:pr-3 sm:pl-1.5 sm:text-sm">
              <CompanyLogo slug={slug} name={name} className="size-5 sm:size-7" />
              {name}
            </button>
          );
        })}
      </div>
      <div className="flex gap-3 text-[13px] font-medium text-primary">
        {selected.length < priorityCompanySlugs.length && (
          <button type="button" className="min-h-10 hover:underline" onClick={() => onChange([...priorityCompanySlugs])}>All three</button>
        )}
        {selected.length > 0 && (
          <button type="button" aria-label="Clear company filters" className="min-h-10 hover:underline" onClick={() => onChange([])}>Clear</button>
        )}
      </div>
    </div>
  );
}

export function CompanyShortcuts({ filters, available, onClose }: {
  filters: DirectoryParams;
  available?: readonly { slug: string }[];
  onClose?: () => void;
}) {
  const companies = priorityCompanies.filter(({ slug }) => !available || available.some(row => row.slug === slug));
  if (!companies.length) return null;
  return (
    <nav aria-label="Featured companies" className="flex flex-wrap items-center gap-1.5 sm:gap-2">
      {companies.map(({ slug, name }) => (
        <Link key={slug} href={withQuery(`/companies/${slug}`, filters)} prefetch={false} onClick={onClose}
          className="inline-flex min-h-10 flex-auto items-center justify-center gap-1 rounded-md border px-1 text-xs font-medium hover:border-primary hover:text-primary sm:flex-none sm:gap-1.5 sm:pr-3 sm:pl-1.5 sm:text-sm">
          <CompanyLogo slug={slug} name={name} className="size-5 sm:size-7" />
          {name}
        </Link>
      ))}
    </nav>
  );
}

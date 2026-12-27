import Link from "next/link";
import { Pin } from "lucide-react";
import { CompanyLogo } from "@/components/company-logo";
import { priorityCompanies, priorityCompanySlugs } from "@/lib/company-priority";
import type { DirectoryParams } from "@/lib/directory";
import { withQuery } from "@/lib/query";

export function CompanyPin({ slug }: { slug: string }) {
  if (!priorityCompanySlugs.includes(slug)) return null;
  return (
    <span className="inline-flex shrink-0 align-middle text-primary" title="Pinned by Lobbied">
      <Pin size={13} aria-hidden /><span className="sr-only">Pinned by Lobbied</span>
    </span>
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

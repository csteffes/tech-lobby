import Link from "next/link";
import { correctionHref, nonprofitHref, reportingYears, type ReportYear } from "@/lib/nonprofits";

export function NonprofitPeriod({ slug, year }: { slug?: string; year: ReportYear }) {
  return (
    <nav aria-label="Funding and lobbying years" className="flex flex-wrap items-center gap-x-4 text-sm">
      <span className="text-muted-foreground">Funding and lobbying</span>
      <div className="flex gap-4">
        {[undefined, ...reportingYears].map((item) => (
          <Link key={item ?? "all"} aria-current={item === year ? "page" : undefined}
            className="flex min-h-11 items-center border-b-2 border-transparent font-medium hover:text-primary aria-[current=page]:border-primary aria-[current=page]:text-primary"
            href={nonprofitHref(slug, item)} scroll={false}>
            {item ?? "All years"}
          </Link>
        ))}
      </div>
    </nav>
  );
}

export function RecordTools({ name }: { name: string }) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-3 border-t py-4 text-sm font-medium text-primary">
      <Link className="hover:underline" href="/method#nonprofits">How we check records</Link>
      <a className="hover:underline" href={correctionHref(name)} target="_blank" rel="noreferrer">Suggest a correction on GitHub ↗</a>
    </div>
  );
}

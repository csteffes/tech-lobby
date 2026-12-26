import Link from "next/link";
import { ExactValue } from "@/components/exact-value";
import { CompanyLogo } from "@/components/company-logo";
import { Delta } from "@/components/delta";
import type { DirectoryRow } from "@/lib/directory";
import { formatMoney, formatRankedMoney, type ScopeId } from "@/lib/format";
import { scopeParam, withQuery } from "@/lib/query";

export function HomeLeaderboard({ rows, period, prior, scope, count }: {
  rows: DirectoryRow[];
  period: string;
  prior: string | null;
  scope: ScopeId;
  count: number;
}) {
  const params = { period, scope: scopeParam(scope) };
  return (
    <section className="min-w-0" aria-labelledby="leaders">
      <h2 id="leaders" className="home-heading">Top spenders</h2>
      <table aria-labelledby="leaders" className="mt-2 mb-3 w-full table-fixed text-right text-[13px] leading-snug font-medium sm:mb-4 sm:text-sm">
        <thead className="text-[11px] text-muted-foreground min-[366px]:text-xs">
          <tr className="h-[30px] border-b [&>th]:font-medium">
            <th scope="col" className="w-[9%] text-left" aria-label="Rank">#</th>
            <th scope="col" className="text-left">Organization</th>
            <th scope="col" className="w-[24%]">All issues</th>
            {prior && <th scope="col" className="w-[18%]">vs Q{prior.slice(-1)}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ rank, name, slug, pct, amount }) => (
            <tr key={slug} className="h-[46px] border-b">
              <td className="text-left text-xs text-muted-foreground">{rank}</td>
              <th scope="row" className="text-left font-medium">
                <Link
                  className="flex items-center gap-1.5 py-2 pr-1 wrap-anywhere underline-offset-3 hover:underline max-[366px]:text-xs sm:gap-2"
                  href={withQuery(`/companies/${slug}`, { ...params, chamber: "congress" })}
                >
                  <CompanyLogo slug={slug} name={name} className="max-[366px]:hidden" />
                  {name}
                </Link>
              </th>
              <td className="font-bold [&_.exact-caption]:right-0 [&_.exact-caption]:left-auto"><ExactValue detail={formatMoney(amount)}>{formatRankedMoney(amount)}</ExactValue></td>
              {prior && <td aria-label={pct === null ? "No comparable prior quarter" : undefined}><Delta pct={pct} /></td>}
            </tr>
          ))}
        </tbody>
      </table>
      <Link className="home-link" href={withQuery("/companies", params)}>
        View all {count.toLocaleString("en-US")} organizations →
      </Link>
    </section>
  );
}

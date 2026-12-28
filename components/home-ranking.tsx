import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { CompanyLogo } from "@/components/company-logo";
import { formatMoney, formatRankedMoney } from "@/lib/format";
import type { HomeQuarter, Ranking } from "@/lib/home-brief";
import type { HomeSpender } from "@/lib/home-spending";
import { withQuery } from "@/lib/query";
import { signedChange } from "@/lib/trend-map";

function shortName(row: HomeSpender) {
  return row.slug === "meta-platforms" ? "Meta" : row.name;
}

function billsHref(row: HomeSpender, { filters }: Ranking | HomeQuarter) {
  return withQuery("/companies/" + row.slug, { ...filters, tab: "bills", view: "disclosures" });
}

export function SpendingLead({ ranking }: { ranking: Ranking | HomeQuarter }) {
  const { contrast } = ranking;
  if (!contrast) return null;
  const { first, peer, ratio } = contrast;
  const lead = "heatmap" in ranking
    ? shortName(first) + " led " + ranking.heatmap.label.slice(0, 2) + " spending among " + ranking.count + " tech and venture firms."
    : "Over four quarters, " + shortName(first) + " reported " + (ratio >= 1.85 && ratio < 2
      ? "nearly twice " + shortName(peer) + "’s lobbying expenses across all issues."
      : formatRankedMoney(first.amount!) + " in lobbying expenses across all issues, compared with " +
        formatRankedMoney(peer.amount!) + " for " + shortName(peer) + ".");
  return (
    <p className="mt-2 max-w-[80ch] text-sm leading-[1.5] text-pretty text-muted-foreground sm:mt-3 sm:text-[clamp(16px,1.6vw,18px)] [&_a]:font-semibold [&_a]:text-foreground [&_a]:underline [&_a]:decoration-border [&_a]:underline-offset-4 [&_a]:hover:text-primary">
      {lead}{" "}
      <Link href={billsHref(peer, ranking)}>{shortName(peer)} named {peer.bills} tracked bills</Link>{" "}
      in its filings, compared with <Link href={billsHref(first, ranking)}>{shortName(first)}’s {first.bills}</Link>.
    </p>
  );
}

const grid = "grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_4.4rem_4rem] items-center gap-2 " +
  "max-[420px]:grid-cols-[6.8rem_1fr_4rem_3.55rem] max-[420px]:gap-1.5 " +
  "min-[760px]:max-[950px]:grid-cols-[7.25rem_1fr_4rem_3.9rem]";

function CompanyRow({ row, ranking }: { row: HomeSpender; ranking: Ranking }) {
  const { leaders, periods, filters } = ranking;
  const history = row.history.slice(-periods.length);
  const maximum = leaders[0].amount ?? 0;
  const name = shortName(row);
  return (
    <li className="border-t">
      <details className="group">
        <summary className={grid + " min-h-[46px] cursor-pointer list-none py-2 text-[13px] sm:text-sm [&::-webkit-details-marker]:hidden"}>
          <span className="flex items-center gap-1.5 font-semibold group-open:text-primary group-hover:text-primary">
            <CompanyLogo slug={row.slug} name={row.name} className="size-[21px] rounded-sm max-[365px]:size-[17px]" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
            <ChevronDown aria-hidden className="size-3 shrink-0 text-muted-foreground group-open:rotate-180" />
          </span>
          <span className="h-[9px] rounded-[2px] bg-primary/[.075]" aria-hidden="true">
            <span className="block h-full rounded-[2px] bg-primary" style={{ width: maximum ? (row.amount ?? 0) * 100 / maximum + "%" : "0%" }} />
          </span>
          <strong className="text-right tracking-tight">{row.amount == null ? "—" : formatRankedMoney(row.amount)}</strong>
          <span className="text-right text-[13px] font-medium text-muted-foreground">
            {row.pct === null ? <>—<span className="sr-only">No comparable quarter</span></> : signedChange(row.pct, true)}
          </span>
          <span className="sr-only">Quarterly totals and disclosures</span>
        </summary>
        <div className="pb-2 text-[13px]">
          <dl className="flex justify-around gap-1 bg-primary/[.04] py-3 text-center">
            {periods.map(({ id, label }, i) => (
              <div key={id}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-0.5 font-medium">
                  {history[i] == null ? "—" : (
                    <Link className="underline-offset-2 hover:underline"
                      aria-label={name + ", " + label + ", " + formatMoney(history[i])}
                      href={withQuery("/companies/" + row.slug, { ...filters, period: id, window: "quarter", tab: "filings" })}>
                      {formatRankedMoney(history[i])}
                    </Link>
                  )}
                </dd>
              </div>
            ))}
          </dl>
          {row.pct === null && <p className="mt-2 text-muted-foreground">No comparable prior quarter.</p>}
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <Link className="home-link inline-flex min-h-10 items-center" href={billsHref(row, ranking)}>
              {row.measures + (row.measures === 1 ? " measure" : " measures")} named in filings →
            </Link>
            <Link className="home-link inline-flex min-h-10 items-center" href={withQuery("/companies/" + row.slug, filters)}>
              {name} profile →
            </Link>
          </div>
        </div>
      </details>
    </li>
  );
}

export function HomeRanking({ ranking }: { ranking: Ranking }) {
  const { periods, range, prior, leaders } = ranking;
  const latest = periods.at(-1)!;
  return (
    <>
      <p className="mb-3 text-[13px] text-muted-foreground">Federal lobbying, all issues · <span className="whitespace-nowrap">{range}</span></p>
      <div className={grid + " pb-1.5 text-[11px] text-muted-foreground sm:text-xs"}>
        <span className="col-span-2">Company</span>
        <span className="text-right">{periods.length === 4 ? "4 quarters" : "Total"}</span>
        <span className="text-right whitespace-nowrap">{prior && latest.label.slice(0, 2) + " vs " + prior.label.slice(0, 2)}</span>
      </div>
      <ol>{leaders.map(row => <CompanyRow key={row.slug} row={row} ranking={ranking} />)}</ol>
      <p className="mt-auto min-h-[54px] border-t pt-3 text-[13px] leading-5 text-pretty text-muted-foreground">
        These filings mention AI and list the House or Senate. They don’t break out spending by issue.
      </p>
    </>
  );
}

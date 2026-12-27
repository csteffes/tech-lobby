import Link from "next/link";
import { CompanyLogo } from "@/components/company-logo";
import { NetworkHighlights } from "@/components/network-highlights";
import { directoryPeriods } from "@/lib/directory";
import { getLobbyingMap } from "@/lib/lobbying-map";
import type { LobbyingMapData, MapPeriod } from "@/lib/lobbying-map-types";
import { networkStories } from "@/lib/network-stories";
import { withQuery } from "@/lib/query";
import { snapshot } from "@/lib/snapshot";
import styles from "./lobbying-map-preview.module.css";

const route = "/research/lobbying-map";

function dates(periods: MapPeriod[]) {
  return periods[0].label + " – " + periods[periods.length - 1].label;
}

type LinkProps = { period: string; company?: string; firm?: string; compact?: boolean };

/** Keep links scoped to the actual four quarters, including on single-quarter profiles. */
export function LobbyingMapLink({ period, company, firm, compact }: LinkProps) {
  const periods = directoryPeriods(period, "trailing4");
  const fallback = periods.length !== 4;
  const profile = company || firm;
  if (profile) {
    const map = getLobbyingMap(period);
    if (!map?.links.some((edge) => company ? edge.company === company : edge.firm === firm)) return null;
  }
  const window = fallback ? directoryPeriods(snapshot.latestPeriodId, "trailing4") : periods;
  if (window.length !== 4) return null;
  const href = withQuery(route, { period: window[3].id, company, firm });
  const label = profile ? "View in The Lobbying Network" : "The Lobbying Network";
  return (
    <Link href={href} prefetch={false} className="group inline-flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
      <span className="home-link group-hover:underline">{label} →</span>
      {(!compact || fallback) && (
        <span className="text-xs font-normal text-muted-foreground">
          {fallback && "Latest four quarters · "}Tech · Congress · {dates(window)}
        </span>
      )}
    </Link>
  );
}

const numbers = ["zero", "one", "two", "three", "four"];

function duration(count: number) {
  return count === 4 ? "all four quarters" : count === 1 ? "one quarter" : numbers[count] + " quarters";
}

// Only send the selected stories and their source links to the browser.
export function LobbyingMapPreview({ map }: { map: LobbyingMapData }) {
  const { preview, periods } = map;
  if (!preview) return null;
  const period = periods[3].id;
  const stories = networkStories(map);
  if (stories.length) {
    return <NetworkHighlights key={period} stories={stories} periods={periods} />;
  }

  // For other windows, keep the data-driven preview and compare the two pictured clients.
  const [left, right] = preview.firms.map((slug) => map.firms.find((f) => f.slug === slug)!.shortName);
  const [top, bottom] = preview.companies.map((slug) => map.companies.find((c) => c.slug === slug)!);
  const [first, second] = preview.counts;
  const story = first === second
    ? `${left} and ${right} both reported work for ${top.shortName} and ${bottom.shortName} in ${duration(first)} each.`
    : `${left} and ${right} both reported work for ${top.shortName} in ${duration(first)} and for ${bottom.shortName} in ${second === 4 ? duration(second) : numbers[second]}.`;

  return (
    <section className={styles.preview} aria-labelledby="map-heading">
      <div>
        <p className="text-xs text-muted-foreground">Tech · Congress · {dates(periods)}</p>
        <h2 id="map-heading" className="home-heading mt-1.5">The Lobbying Network</h2>
        <p className="mt-2 mb-2.5 max-w-[54ch] text-sm leading-relaxed text-muted-foreground">{story}</p>
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-2">
          <Link href={withQuery(route, { period })} prefetch={false} className={"home-link " + styles.action}>
            Explore the network →
          </Link>
          <Link
            href={withQuery(route, { period, quarter: "all", company: top.slug, compare: bottom.slug })}
            prefetch={false} className="home-link relative z-10"
          >
            Compare {top.shortName} and {bottom.shortName} →
          </Link>
        </div>
      </div>
      <div className={styles.sketch} aria-hidden="true">
        <svg viewBox="0 0 300 142" preserveAspectRatio="none">
          <path vectorEffect="non-scaling-stroke" d="M48 67 Q103 44 150 24 Q197 46 252 67 Q197 86 150 118 Q103 86 48 67Z" />
        </svg>
        {[top, bottom].map((company) => (
          <span key={company.slug} className={styles.company}>
            <CompanyLogo slug={company.slug} name={company.name} className="size-[26px] rounded-full" />
            <span>{company.shortName}</span>
          </span>
        ))}
        {[left, right].map((name, i) => (
          <span key={preview.firms[i]} className={styles.firm}><span>{name}</span></span>
        ))}
      </div>
    </section>
  );
}

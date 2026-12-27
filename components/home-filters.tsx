import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { scopeParam, withQuery } from "@/lib/query";
import { buildHref, snapshot } from "@/lib/snapshot";

const tabs = [
  { scope: "tech-company", label: "Tech" },
  { scope: "all", label: "All organizations" },
] as const;

type HomeScope = (typeof tabs)[number]["scope"];

export function HomeFilters({ period, scope, rolling = false }: { period: string; scope: HomeScope; rolling?: boolean }) {
  const { periods } = snapshot;
  const index = periods.findIndex(({ id }) => id === period);
  const choice = "inline-flex min-h-10 items-center justify-center rounded-md px-2.5 min-[960px]:max-[1100px]:px-1.5 hover:bg-secondary hover:text-primary aria-[current=page]:bg-primary/10 aria-[current=page]:text-primary";

  function scopeHref(next: HomeScope) {
    if (!rolling) return buildHref("/", { period, scope: next });
    if (period === snapshot.latestPeriodId) return buildHref("/", { scope: next });
    return withQuery("/", { period, scope: scopeParam(next), window: "trailing4" });
  }

  function arrow(offset: -1 | 1) {
    const target = periods[index + offset];
    const Icon = offset === -1 ? ChevronLeft : ChevronRight;
    const label = offset === -1 ? "Previous quarter" : "Next quarter";
    const size = "grid h-11 w-10 place-items-center rounded-md min-[400px]:w-11 min-[960px]:max-[1100px]:w-8";
    return target ? (
      <Link
        aria-label={label}
        title={target.label}
        href={buildHref("/", { period: target.id, scope })}
        scroll={false}
        className={size + " hover:bg-secondary hover:text-primary"}
      >
        <Icon size={19} aria-hidden="true" />
      </Link>
    ) : (
      <span role="link" aria-disabled="true" aria-label={label} className={size + " opacity-25"}>
        <Icon size={19} aria-hidden="true" />
      </span>
    );
  }

  return (
    <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 border-b">
      <nav aria-label="Organizations" className="-mb-px flex gap-4 self-stretch max-[560px]:w-full max-[560px]:border-b">
        {tabs.map((tab) => (
          <Link
            key={tab.scope}
            href={scopeHref(tab.scope)}
            scroll={false}
            aria-current={scope === tab.scope ? "page" : undefined}
            className="inline-flex min-h-11 min-w-11 items-center justify-center border-b-2 border-transparent text-sm font-semibold text-muted-foreground hover:text-primary aria-[current=page]:border-primary aria-[current=page]:text-primary"
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      <div role="group" aria-label="Reporting period" className="flex items-center gap-1 py-1 text-sm font-semibold max-[560px]:w-full max-[560px]:justify-between">
        {periods.length >= 4 && (
          <Link href={buildHref("/", { scope })} scroll={false} aria-current={rolling ? "page" : undefined} className={choice}>
            Last 4 quarters
          </Link>
        )}
        <div className="flex items-center">
          {arrow(-1)}
          <Link href={buildHref("/", { period, scope })} scroll={false} aria-current={rolling ? undefined : "page"} className={choice}>
            <span aria-live="polite" aria-atomic="true">{periods[index].label}</span>
          </Link>
          {arrow(1)}
        </div>
      </div>
    </div>
  );
}

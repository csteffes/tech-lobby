import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { buildHref, snapshot } from "@/lib/snapshot";

const tabs = [
  { scope: "tech-company", label: "Tech" },
  { scope: "all", label: "All organizations" },
] as const;

type HomeScope = (typeof tabs)[number]["scope"];

export function HomeFilters({ period, scope }: { period: string; scope: HomeScope }) {
  const { periods } = snapshot;
  const index = periods.findIndex(({ id }) => id === period);

  function arrow(offset: -1 | 1) {
    const target = periods[index + offset];
    const Icon = offset === -1 ? ChevronLeft : ChevronRight;
    const label = offset === -1 ? "Previous quarter" : "Next quarter";
    const size = "grid h-11 w-10 place-items-center rounded-md min-[400px]:w-11";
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
    <div className="mt-3 flex flex-wrap items-center justify-between gap-x-2 border-b sm:mt-4">
      <nav aria-label="Organizations" className="-mb-px flex gap-4 sm:gap-6">
        {tabs.map((tab) => (
          <Link
            key={tab.scope}
            href={buildHref("/", { period, scope: tab.scope })}
            scroll={false}
            aria-current={scope === tab.scope ? "page" : undefined}
            className="inline-flex min-h-11 min-w-11 items-center justify-center border-b-[3px] border-transparent pt-[3px] text-sm font-semibold text-muted-foreground hover:text-primary aria-[current=page]:border-primary aria-[current=page]:text-primary sm:text-base"
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      <div role="group" aria-label="Reporting quarter" className="-mr-3 flex items-center text-sm font-semibold max-[359px]:order-first max-[359px]:-ml-3 max-[359px]:basis-full sm:text-[15px]">
        {arrow(-1)}
        <span aria-live="polite" aria-atomic="true" className="min-w-[4.25rem] text-center">
          {periods[index].label}
        </span>
        {arrow(1)}
      </div>
    </div>
  );
}

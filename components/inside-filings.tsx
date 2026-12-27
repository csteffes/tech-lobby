import { ChevronDown } from "lucide-react";
import Link from "next/link";
import type { HomeBill, HomeBillTie } from "@/lib/home-bills";
import { featuredOverlap } from "@/lib/home-brief";
import { snapshot } from "@/lib/snapshot";

type Overlap = NonNullable<ReturnType<typeof featuredOverlap>>;

function Matrix({ pair }: { pair: Overlap }) {
  const { house, senate, both, houseOnly, senateOnly } = pair;
  const clients = [...houseOnly, ...both, ...senateOnly];
  const description = houseOnly.length + " House only, " + both.length + " both, " + senateOnly.length + " Senate only.";
  return (
    <figure aria-label={description} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-2 text-[13px] sm:gap-x-3">
      <figcaption className="col-start-2 text-center font-semibold text-primary">{both.length} in both</figcaption>
      <div aria-hidden="true" className="col-start-2 row-span-2 row-start-2 grid h-[72px] grid-flow-col auto-cols-fr">
        {clients.map((client, i) => {
          const inHouse = i < house.companyCount;
          const inSenate = i >= houseOnly.length;
          return (
            <span key={client.slug} className="relative grid grid-rows-2 place-items-center">
              {inHouse && inSenate && <span className="absolute h-1/2 w-[38%] max-w-[6px] bg-primary/20" />}
              {inHouse && <span className={"relative row-start-1 aspect-square w-3/4 max-w-[13px] rounded-full " + (inSenate ? "bg-primary" : "bg-muted-foreground")} />}
              {inSenate && <span className={"relative row-start-2 aspect-square w-3/4 max-w-[13px] rounded-full " + (inHouse ? "bg-primary" : "bg-muted-foreground")} />}
            </span>
          );
        })}
      </div>
      {[house, senate].map((bill, i) => (
        <div key={bill.slug} className="contents">
          <Link href={"/bills/" + bill.slug + "?evidence=lobbying#tech-ties"} className="col-start-1 flex min-h-9 items-center font-semibold hover:text-primary hover:underline" style={{ gridRow: i + 2 }}>
            {bill.label}
          </Link>
          <strong className="col-start-3 text-[15px]" style={{ gridRow: i + 2 }}>{bill.companyCount}</strong>
        </div>
      ))}
    </figure>
  );
}

function Evidence({ bill, client }: { bill: HomeBill; client: HomeBillTie }) {
  const tie = bill.lobbying.find(c => c.slug === client.slug);
  const source = tie?.records[0]?.sources[0];
  if (!source) return <span className="text-muted-foreground">—</span>;
  return (
    <a className="home-link inline-flex min-h-11 items-center" href={source.url} target="_blank" rel="noopener noreferrer"
      aria-label={client.name + " · " + bill.label + " · " + source.label}>
      {bill.label} ↗
    </a>
  );
}

export function InsideFilings() {
  const pair = featuredOverlap();
  if (!pair) return null;
  const { house, senate, houseOnly, both, senateOnly, total } = pair;
  const range = snapshot.periods[0].label + " through " + snapshot.periods.at(-1)!.label;
  return (
    <section className="grid items-start gap-x-[5%] gap-y-4 border-t border-foreground py-6 min-[760px]:grid-cols-2" aria-labelledby="finding">
      <div>
        <p className="mb-2 text-[11px] font-bold tracking-[.09em] text-primary uppercase">Inside the filings</p>
        <h2 id="finding" className="font-heading text-[clamp(24px,3vw,34px)] leading-[1.12] font-extrabold tracking-[-.045em]">
          {both.length} tech companies named both versions of the {house.title}.
        </h2>
        <p className="mt-2.5 max-w-[56ch] text-[13px] leading-5 text-pretty text-muted-foreground">
          From {range}, {total} distinct tech companies named at least one version in lobbying reports.
          A mention alone doesn’t show support or opposition.
        </p>
      </div>
      <div className="self-center">
        <Matrix pair={pair} />
        <details className="group">
          <summary className="home-link mx-auto flex min-h-11 w-fit cursor-pointer list-none items-center gap-1 [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">See the {total} companies</span><span className="hidden group-open:inline">Hide companies</span>
            <ChevronDown aria-hidden className="size-4 group-open:rotate-180" />
          </summary>
          <p className="mb-3 text-xs leading-5 text-muted-foreground">
            Each link opens one original filing. Select a bill number in the graphic for all records.
          </p>
          {([["Both bills", both], ["House only", houseOnly], ["Senate only", senateOnly]] as const).map(([label, rows]) =>
            rows.length > 0 && <div key={label}>
              <h3 className="border-b bg-muted px-1.5 py-1 text-xs font-semibold">{label} · {rows.length}</h3>
              <ul className="divide-y">
                {rows.map(client => (
                  <li key={client.slug} className="grid grid-cols-[1fr_5.25rem_4.2rem] items-center gap-x-1 text-[13px]">
                    <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{client.name}</span>
                    <Evidence bill={house} client={client} />
                    <Evidence bill={senate} client={client} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </details>
      </div>
    </section>
  );
}

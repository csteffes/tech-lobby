"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { SourceLink } from "@/components/ui-bits";
import type { billTimeline } from "@/lib/bill-timeline";

type Timeline = ReturnType<typeof billTimeline>;
type Day = Timeline["days"][number];

function Reports({ filings }: Pick<Day, "filings">) {
  const link = (item: Day["filings"][number]) => <SourceLink href={item.url}>{item.label}</SourceLink>;
  if (!filings.length) return null;
  if (filings.length === 1) return <p><strong>Lobbying report posted</strong> · {link(filings[0])}</p>;
  return (
    <details>
      <summary className="cursor-pointer font-semibold hover:text-primary">
        {filings.length} lobbying reports posted
      </summary>
      <ul className="mt-1 space-y-1 text-[13px]">
        {filings.map(item => <li key={item.url}>{link(item)}</li>)}
      </ul>
    </details>
  );
}

export function EvidenceTimeline({ sponsor, days }: Timeline) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    function reveal() {
      if (el && location.hash === "#" + el.id) {
        el.open = true;
        el.scrollIntoView({ block: "start" });
      }
    }
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, []);

  const gifts = days.some(day => day.campaign.length);
  const reports = days.some(day => day.filings.length);
  return (
    <details id="evidence-timeline" ref={ref} onToggle={e => setOpen(e.currentTarget.open)}
      className="group/timeline scroll-mt-20 border-t text-sm">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 pt-3 hover:text-primary [&::-webkit-details-marker]:hidden">
        <span>
          <span className="home-heading">Evidence timeline</span>
          <span className="mt-1 block text-[13px] text-muted-foreground">
            Congressional milestones{reports && " · Lobbying reports"}{gifts && " · Contributions to the sponsor’s campaign"}
          </span>
        </span>
        <ChevronDown aria-hidden className="size-5 shrink-0 text-primary transition-transform group-open/timeline:rotate-180 motion-reduce:transition-none" />
      </summary>
      {open && <>
        <p className="mt-3 max-w-3xl text-[13px] leading-5 text-muted-foreground">
          Selected dated records, earliest first.{" "}
          {reports && "Dates for lobbying reports show when they were posted. The reports don’t document individual meeting dates. "}
          {gifts && <>These contributions went to {sponsor}’s campaign. PAC totals appear on the date of the latest reported entry.
            Timing alone doesn’t establish a connection to this bill.</>}
        </p>
        <ol className="mt-4 divide-y border-t">
          {days.map(day => (
            <li key={day.date} className="grid gap-2 py-3 sm:grid-cols-[7rem_1fr] sm:gap-4">
              <time dateTime={day.date} className="text-[13px] font-medium text-muted-foreground tabular-nums">{day.dateLabel}</time>
              <div className="space-y-3 leading-5">
                {[...day.congress, ...day.campaign].map((entry, i) => (
                  <div key={i}>
                    <p><strong>{entry.label}</strong> · <SourceLink href={entry.url}>{entry.source}</SourceLink></p>
                    {entry.detail && <p className="mt-0.5 text-[13px] text-muted-foreground">{entry.detail}</p>}
                  </div>
                ))}
                <Reports filings={day.filings} />
              </div>
            </li>
          ))}
        </ol>
      </>}
    </details>
  );
}

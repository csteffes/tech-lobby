"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

const views = [
  { id: "newest", label: "Newest" },
  { id: "filed", label: "With filings" },
] as const;

export function BillLists({ newest, filed }: { newest: ReactNode; filed: ReactNode }) {
  const [view, setView] = useState<(typeof views)[number]["id"]>("newest");
  return (
    <section id="bills" aria-labelledby="bill-title" className="flex min-w-0 flex-col border-t border-foreground py-5 min-[760px]:border-0 min-[760px]:py-0 min-[760px]:pl-[6%]">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <h2 id="bill-title" className="font-heading text-[clamp(21px,2.5vw,28px)] leading-tight font-extrabold tracking-[-.045em]">AI bills</h2>
        <div className="flex gap-4 text-[13px] font-medium" role="group" aria-label="Which bills to show">
          {views.map(({ id, label }) => (
            <button key={id} type="button" aria-pressed={view === id} aria-controls="recent-bills" onClick={() => setView(id)}
              className="min-h-10 border-b-2 border-transparent text-muted-foreground hover:text-primary aria-pressed:border-primary aria-pressed:font-semibold aria-pressed:text-primary pointer-coarse:min-h-11">
              {label}
            </button>
          ))}
        </div>
      </div>
      <div id="recent-bills" aria-live="polite" className="flex flex-1 flex-col">
        {view === "newest" ? newest : filed}
      </div>
      <Link className="home-link mt-1 inline-flex min-h-10 items-center self-start" href="/bills">All AI bills →</Link>
    </section>
  );
}

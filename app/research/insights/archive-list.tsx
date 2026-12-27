"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Search } from "lucide-react";
import { CompanyLogo } from "@/components/company-logo";
import { insightMatches } from "@/lib/insight-search";
import type { InsightSummary } from "@/lib/insight-archive";

export function ArchiveList({ items }: { items: InsightSummary[] }) {
  const [category, setCategory] = useState("All");
  const [query, setQuery] = useState("");
  const results = items.filter((item) =>
    (category === "All" || item.category === category) && insightMatches(item, query));
  return (
    <section aria-label="Insights archive">
      <div className="flex flex-col-reverse justify-between gap-2 border-b sm:flex-row sm:items-center">
        <div role="group" aria-label="Filter by topic" className="flex gap-5 text-sm font-semibold sm:gap-7">
          {["All", "People", "Firms", "Bills"].map((topic) => (
            <button key={topic} type="button" aria-pressed={category === topic} onClick={() => setCategory(topic)}
              className="-mb-px min-h-12 min-w-9 border-b-[3px] border-transparent pt-[3px] text-muted-foreground hover:text-primary aria-pressed:border-primary aria-pressed:text-primary sm:min-h-15">
              {topic}
            </button>
          ))}
        </div>
        <label className="relative flex items-center sm:w-80">
          <Search size={17} aria-hidden className="pointer-events-none absolute left-3 text-muted-foreground" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search insights"
            placeholder="Search companies, firms or bills" className="h-11 w-full min-w-0 rounded-md border pr-3 pl-9 sm:text-sm" />
        </label>
      </div>
      <p role="status" className="sr-only">{results.length} {results.length === 1 ? "insight" : "insights"}</p>
      <ul className="divide-y border-b">
        {results.map(({ slug, headline, copy, category, count, companies, windowLabel }) => (
          <li key={slug}>
            <Link href={"/research/insights/" + slug} prefetch={false}
              className="group grid items-center gap-x-6 gap-y-3 py-6 sm:grid-cols-[1fr_auto] lg:grid-cols-[1fr_auto_auto] lg:gap-x-10 lg:py-6">
              <div className="flex items-center gap-3 text-xs text-muted-foreground sm:col-span-2 lg:col-span-1">
                <span className="font-bold text-primary">{category}</span>
                <span>{windowLabel}</span>
                <span>· {count} sources</span>
              </div>
              <div className="max-w-[790px] lg:col-start-1">
                <h2 className="font-heading text-[22px] leading-[1.13] font-extrabold tracking-[-.035em] text-balance group-hover:text-primary sm:text-[26px]">{headline}</h2>
                <p className="mt-2 text-sm leading-relaxed text-pretty text-muted-foreground">{copy}</p>
              </div>
              <div className="flex items-center -space-x-1.5 lg:col-start-2 lg:row-span-2 lg:row-start-1" aria-hidden>
                {companies.map(({ slug, label }) => (
                  <span key={slug} className="grid size-10 place-items-center rounded-full border bg-white shadow-xs sm:size-12">
                    <CompanyLogo slug={slug} name={label} className="size-7 sm:size-8" />
                  </span>
                ))}
              </div>
              <ArrowRight size={21} aria-hidden className="hidden text-primary motion-safe:transition-transform motion-safe:group-hover:translate-x-1 lg:col-start-3 lg:row-span-2 lg:row-start-1 lg:block" />
            </Link>
          </li>
        ))}
      </ul>
      {!results.length && (
        <div className="py-10 text-center text-sm">
          <p>No insights match your filters.</p>
          <button type="button" className="min-h-11 font-semibold text-primary hover:underline"
            onClick={() => { setQuery(""); setCategory("All"); }}>Clear filters</button>
        </div>
      )}
    </section>
  );
}

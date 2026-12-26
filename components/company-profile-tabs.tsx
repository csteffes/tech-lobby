"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "positions", label: "Positions" },
  { id: "bills", label: "Bills" },
  { id: "relationships", label: "Relationships" },
  { id: "money", label: "Money" },
  { id: "filings", label: "Filings" },
] as const;

export type CompanyTabId = (typeof TABS)[number]["id"];

export function CompanyProfileTabs({
  overview,
  positions,
  bills,
  relationships,
  money,
  filings,
}: {
  overview: ReactNode;
  positions: ReactNode;
  bills: ReactNode;
  relationships: ReactNode;
  money: ReactNode;
  filings: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const requested = searchParams.get("tab");
  const tab: CompanyTabId = TABS.some((item) => item.id === requested) ? (requested as CompanyTabId) : "overview";
  const panels = { overview, positions, bills, relationships, money, filings };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-x-4 gap-y-1 border-b border-border" role="tablist" aria-label="Company profile">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => {
              const params = new URLSearchParams(searchParams.toString());
              if (item.id === "overview") params.delete("tab");
              else params.set("tab", item.id);
              const qs = params.toString();
              router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
            }}
            className={
              tab === item.id
                ? "border-b-2 border-primary py-2 text-sm font-medium text-foreground"
                : "border-b-2 border-transparent py-2 text-sm font-medium text-muted-foreground hover:text-foreground"
            }
          >
            {item.label}
          </button>
        ))}
      </div>
      <div role="tabpanel">{panels[tab]}</div>
    </div>
  );
}

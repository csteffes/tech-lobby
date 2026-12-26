import Link from "next/link";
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
  requested,
  href,
  ...panels
}: Record<CompanyTabId, ReactNode> & {
  requested?: string;
  href: (tab: CompanyTabId) => string;
}) {
  const tab = TABS.find((item) => item.id === requested)?.id ?? "overview";
  return (
    <div className="space-y-5">
      <nav className="flex flex-wrap gap-x-5 gap-y-1 border-b border-border" aria-label="Company profile">
        {TABS.map((item) => (
          <Link
            key={item.id}
            href={href(item.id)}
            scroll={false}
            aria-current={item.id === tab ? "page" : undefined}
            className={
              tab === item.id
                ? "border-b-2 border-primary py-2.5 text-sm font-medium text-foreground"
                : "border-b-2 border-transparent py-2.5 text-sm font-medium text-muted-foreground hover:text-foreground"
            }
          >
            {item.label}
          </Link>
        ))}
      </nav>
      {panels[tab]}
    </div>
  );
}

"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useId, useRef, useState } from "react";
import { Bookmark, Menu, Search, X } from "lucide-react";
import { cn } from "cn";
import { GlobalSearch } from "@/components/global-search";
import { Logo } from "@/components/logo";
import { withQuery } from "@/lib/query";
import type { DirectoryParams } from "@/lib/directory";

const links = [
  { href: "/companies", label: "Companies", related: ["/firms", "/trends", "/filings"] },
  { href: "/bills", label: "Bills" },
  { href: "/people", label: "Congress" },
  { href: "/money", label: "Campaign money" },
  {
    href: "/research",
    label: "Research",
    related: ["/nonprofits", "/compare", "/objectives", "/timelines", "/fingerprints", "/provisions", "/burdens", "/network", "/door", "/feed"],
  },
];

const iconClass = "grid size-11 cursor-pointer place-items-center rounded-md hover:text-primary focus-visible:outline-2 focus-visible:outline-ring aria-expanded:text-primary min-[831px]:h-10 min-[831px]:w-9";

function Header({
  pathname = "",
  filters = {},
}: {
  pathname?: string;
  filters?: DirectoryParams;
}) {
  const { period, scope } = filters;
  const [panel, setPanel] = useState<"menu" | "search" | null>(null);
  const header = useRef<HTMLElement>(null);
  const nav = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const searchId = useId();
  const close = () => setPanel(null);

  useEffect(() => {
    if (!panel) return;
    if (panel === "menu") nav.current?.querySelector("a")?.focus({ preventScroll: true });

    function dismissOutside(event: Event) {
      if (!header.current?.contains(event.target as Node)) setPanel(null);
    }
    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setPanel(null);
      (panel === "search" ? searchButton : menuButton).current?.focus();
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
      document.removeEventListener("keydown", dismissOnEscape);
    };
  }, [panel]);

  function isSection(href: string) {
    return pathname === href || pathname.startsWith(href + "/");
  }

  return (
    <header ref={header} className="sticky top-0 z-30 border-b border-border bg-background">
      <div className="relative mx-auto flex min-h-[53px] w-full max-w-[1200px] items-center gap-1.5 pr-2 pl-4 sm:px-6 min-[696px]:min-h-[59px] min-[831px]:gap-4">
        <Link
          href={withQuery("/", { period, scope: scope === "all" ? "all" : undefined, window: filters.window === "trailing4" ? "trailing4" : undefined })}
          onClick={close}
          className="mr-auto inline-flex shrink-0 items-center py-2 focus-visible:outline-2 focus-visible:outline-ring"
          aria-label="Lobbied home"
        >
          <Logo />
        </Link>
        <nav
          ref={nav}
          id={menuId}
          aria-label="Primary"
          className={cn(
            "max-[831px]:absolute max-[831px]:inset-x-0 max-[831px]:top-full max-[831px]:max-h-[calc(100dvh-60px)] max-[831px]:overflow-y-auto max-[831px]:overscroll-contain max-[831px]:border-b max-[831px]:bg-background max-[831px]:px-4 max-[831px]:pb-2",
            panel !== "menu" && "max-[831px]:hidden",
            "min-[831px]:flex min-[831px]:items-center min-[831px]:gap-[clamp(12px,2.2vw,25px)]",
          )}
        >
          {links.map(({ href, label, related }) => {
            const active = isSection(href) || related?.some(isSection);
            return (
              <Link
                key={href}
                href={href === "/companies" ? withQuery(href, filters) : href}
                aria-current={pathname === href ? "page" : active ? "location" : undefined}
                onClick={close}
                className={cn(
                  "flex min-h-11 items-center whitespace-nowrap border-t text-[15px] font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring min-[831px]:border-t-0 min-[831px]:text-[13px]",
                  active && "text-primary",
                )}
              >
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center">
          <button
            type="button"
            ref={searchButton}
            aria-label={panel === "search" ? "Close search" : "Search"}
            aria-expanded={panel === "search"}
            aria-controls={panel === "search" ? searchId : undefined}
            className={iconClass}
            onClick={() => setPanel(panel === "search" ? null : "search")}
          >
            {panel === "search" ? <X size={18} aria-hidden="true" /> : <Search size={18} aria-hidden="true" />}
          </button>
          <Link
            href="/watch"
            aria-label="Watchlist"
            aria-current={pathname === "/watch" ? "page" : undefined}
            className={cn(iconClass, pathname === "/watch" && "text-primary")}
            onClick={close}
          >
            <Bookmark size={18} aria-hidden="true" />
          </Link>
          <button
            type="button"
            ref={menuButton}
            aria-label={panel === "menu" ? "Close menu" : "Open menu"}
            aria-expanded={panel === "menu"}
            aria-controls={menuId}
            className={cn(iconClass, "min-[831px]:hidden")}
            onClick={() => setPanel(panel === "menu" ? null : "menu")}
          >
            {panel === "menu" ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
          </button>
        </div>
        {panel === "search" && <GlobalSearch filters={filters} id={searchId} onClose={close} />}
      </div>
    </header>
  );
}

function CurrentHeader() {
  const pathname = usePathname();
  const params = useSearchParams();
  const window = params.get("window");
  const filters = {
    period: params.get("period") ?? undefined,
    scope: params.get("scope") ?? undefined,
    chamber: params.get("chamber") ?? undefined,
    window: window === "trailing4" || window === "all" ? window : undefined,
    sort: params.get("sort") ?? undefined,
  };
  return <Header key={pathname + "?" + params.toString()} pathname={pathname} filters={filters} />;
}

export function SiteHeader() {
  return (
    <Suspense fallback={<Header />}>
      <CurrentHeader />
    </Suspense>
  );
}

"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useId, useRef, useState } from "react";
import { Bookmark, ChevronDown, Menu, X } from "lucide-react";
import { cn } from "cn";
import { GlobalSearch } from "@/components/global-search";
import { Logo } from "@/components/logo";

type NavItem = { href: string; label: string };
type NavGroup = { label: string; href: string; items: NavItem[] };

const groups: NavGroup[] = [
  {
    label: "Companies",
    href: "/companies",
    items: [
      { href: "/companies", label: "Directory" },
      { href: "/firms", label: "Lobbying firms" },
      { href: "/trends", label: "Trends" },
      { href: "/filings", label: "Filing search" },
    ],
  },
  {
    label: "Policy",
    href: "/compare",
    items: [
      { href: "/compare", label: "Compare" },
      { href: "/timelines", label: "Position histories" },
      { href: "/objectives", label: "Objectives and outcomes" },
    ],
  },
  {
    label: "Legislation",
    href: "/bills",
    items: [
      { href: "/bills", label: "Bills" },
      { href: "/fingerprints", label: "Legislative fingerprints" },
      { href: "/provisions", label: "Provisions across bills" },
      { href: "/burdens", label: "Coverage and exemptions" },
    ],
  },
  {
    label: "Research",
    href: "/research",
    items: [
      { href: "/research", label: "Research index" },
      { href: "/network", label: "Influence network" },
      { href: "/door", label: "Revolving door" },
      { href: "/feed", label: "Feed" },
    ],
  },
];

const flatLinks: NavItem[] = [
  { href: "/", label: "Overview" },
  { href: "/people", label: "Congress" },
  { href: "/money", label: "Money" },
];

function isActive(pathname: string | null, href: string) {
  if (!pathname) return false;
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function groupActive(pathname: string | null, group: NavGroup) {
  return group.items.some((item) => isActive(pathname, item.href));
}

function carryParams(href: string, searchParams: URLSearchParams) {
  if (!href.startsWith("/companies") && !href.startsWith("/filings") && href !== "/trends" && href !== "/") {
    return href;
  }
  const next = new URLSearchParams();
  const period = searchParams.get("period");
  const scope = searchParams.get("scope");
  if (period && (href.startsWith("/companies") || href.startsWith("/filings") || href === "/")) next.set("period", period);
  if (scope && (href.startsWith("/companies") || href.startsWith("/filings") || href === "/" || href === "/trends")) {
    next.set("scope", scope);
  }
  const qs = next.toString();
  return qs ? `${href}?${qs}` : href;
}

function NavLink({
  href,
  label,
  active,
  onClick,
  className,
}: {
  href: string;
  label: string;
  active: boolean;
  onClick?: () => void;
  className?: string;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(
        "border-b-2 py-2 text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
        active
          ? "border-primary text-foreground"
          : "border-transparent text-muted-foreground hover:text-foreground",
        className,
      )}
    >
      {label}
    </Link>
  );
}

function HeaderNav({ pathname }: { pathname: string | null }) {
  const searchParams = useSearchParams();
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const navRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const watchActive = isActive(pathname, "/watch");

  useEffect(() => {
    function onPointer(event: MouseEvent) {
      if (!navRef.current?.contains(event.target as Node)) setOpenGroup(null);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpenGroup(null);
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <div className="flex min-w-0 flex-1 items-center justify-end gap-3" ref={navRef}>
      <nav className="hidden min-w-0 items-center gap-3 lg:flex" aria-label="Primary">
        <NavLink href={carryParams("/", searchParams)} label="Overview" active={isActive(pathname, "/")} />
        {groups.map((group) => {
          const open = openGroup === group.label;
          const active = groupActive(pathname, group);
          return (
            <div className="relative" key={group.label}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenGroup(open ? null : group.label)}
                className={cn(
                  "inline-flex items-center gap-1 border-b-2 py-2 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                  active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {group.label}
                <ChevronDown className="size-3.5" aria-hidden="true" />
              </button>
              {open ? (
                <div className="absolute top-full left-0 z-40 mt-1 min-w-48 rounded-md border border-border bg-background py-1">
                  {group.items.map((item) => (
                    <Link
                      key={item.href}
                      href={carryParams(item.href, searchParams)}
                      onClick={() => setOpenGroup(null)}
                      aria-current={isActive(pathname, item.href) ? "page" : undefined}
                      className={cn(
                        "block px-3 py-2 text-sm outline-none hover:bg-muted focus-visible:bg-muted",
                        isActive(pathname, item.href) ? "font-medium text-foreground" : "text-muted-foreground",
                      )}
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
        {flatLinks.filter((link) => link.href !== "/").map((link) => (
          <NavLink key={link.href} href={link.href} label={link.label} active={isActive(pathname, link.href)} />
        ))}
      </nav>

      <GlobalSearch />

      <div className="flex items-center gap-2">
        <Link
          href="/watch"
          aria-current={watchActive ? "page" : undefined}
          aria-label="Watchlist"
          className={cn(
            "inline-flex size-9 items-center justify-center rounded-md border outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
            watchActive
              ? "border-primary text-foreground"
              : "border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground",
          )}
        >
          <Bookmark className="size-3.5" aria-hidden="true" />
        </Link>
        <button
          type="button"
          className="inline-flex size-9 items-center justify-center rounded-md border border-border text-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/40 lg:hidden"
          aria-expanded={menuOpen}
          aria-controls={menuId}
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X className="size-4" /> : <Menu className="size-4" />}
        </button>
      </div>

      {menuOpen ? (
        <nav id={menuId} className="absolute inset-x-0 top-full border-b border-border bg-background px-4 py-3 lg:hidden" aria-label="Primary">
          <div className="flex flex-col gap-3">
            <NavLink className="block" href={carryParams("/", searchParams)} label="Overview" active={isActive(pathname, "/")} onClick={() => setMenuOpen(false)} />
            {groups.map((group) => (
              <div key={group.label} className="flex flex-col">
                <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{group.label}</p>
                {group.items.map((item) => (
                  <NavLink
                    key={item.href}
                    className="block"
                    href={carryParams(item.href, searchParams)}
                    label={item.label}
                    active={isActive(pathname, item.href)}
                    onClick={() => setMenuOpen(false)}
                  />
                ))}
              </div>
            ))}
            {flatLinks.filter((link) => link.href !== "/").map((link) => (
              <NavLink
                key={link.href}
                className="block"
                href={link.href}
                label={link.label}
                active={isActive(pathname, link.href)}
                onClick={() => setMenuOpen(false)}
              />
            ))}
          </div>
        </nav>
      ) : null}
    </div>
  );
}

function ActiveHeaderNav() {
  const pathname = usePathname();
  return <HeaderNav pathname={pathname} />;
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background">
      <div className="relative mx-auto flex w-full max-w-[1200px] items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link href="/" className="shrink-0 outline-none focus-visible:ring-3 focus-visible:ring-ring/40" aria-label="Lobbied home">
          <Logo />
        </Link>
        <Suspense fallback={<div className="h-9" />}>
          <ActiveHeaderNav />
        </Suspense>
      </div>
    </header>
  );
}

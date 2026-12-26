"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useId, useRef, useState } from "react";
import { Bookmark, ChevronDown, Menu, X } from "lucide-react";
import { cn } from "cn";
import { Logo } from "@/components/logo";

const primaryLinks = [
  { href: "/", label: "Overview" },
  { href: "/trends", label: "Trends" },
  { href: "/companies", label: "Companies" },
  { href: "/compare", label: "Compare" },
  { href: "/bills", label: "Bills" },
  { href: "/people", label: "Congress" },
  { href: "/money", label: "Money" },
];

const moreLinks = [
  { href: "/firms", label: "Firms" },
  { href: "/feed", label: "Feed" },
  { href: "/research", label: "Research" },
  { href: "/method", label: "Method" },
];

function isActive(pathname: string | null, href: string) {
  if (!pathname) return false;
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavLink({
  href,
  label,
  active,
  onClick,
}: {
  href: string;
  label: string;
  active: boolean;
  onClick?: () => void;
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
      )}
    >
      {label}
    </Link>
  );
}

function HeaderNav({ pathname }: { pathname: string | null }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const moreId = useId();
  const moreActive = moreLinks.some((link) => isActive(pathname, link.href));
  const watchActive = isActive(pathname, "/watch");

  useEffect(() => {
    function onPointer(event: MouseEvent) {
      if (!moreRef.current?.contains(event.target as Node)) setMoreOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMoreOpen(false);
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
    <div className="flex min-w-0 flex-1 items-center justify-end gap-4">
      <nav className="hidden min-w-0 items-center gap-4 lg:flex" aria-label="Primary">
        {primaryLinks.map((link) => (
          <NavLink key={link.href} href={link.href} label={link.label} active={isActive(pathname, link.href)} />
        ))}
        <div className="relative" ref={moreRef}>
          <button
            type="button"
            aria-expanded={moreOpen}
            aria-controls={moreId}
            onClick={() => setMoreOpen((open) => !open)}
            className={cn(
              "inline-flex items-center gap-1 border-b-2 py-2 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
              moreActive ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            More
            <ChevronDown className="size-3.5" aria-hidden="true" />
          </button>
          {moreOpen ? (
            <div
              id={moreId}
              className="absolute top-full right-0 z-40 mt-1 min-w-40 rounded-md border border-border bg-background py-1"
            >
              {moreLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMoreOpen(false)}
                  aria-current={isActive(pathname, link.href) ? "page" : undefined}
                  className={cn(
                    "block px-3 py-2 text-sm outline-none hover:bg-muted focus-visible:bg-muted",
                    isActive(pathname, link.href) ? "font-medium text-foreground" : "text-muted-foreground",
                  )}
                >
                  {link.label}
                </Link>
              ))}
            </div>
          ) : null}
        </div>
      </nav>

      <div className="flex items-center gap-2">
        <Link
          href="/watch"
          aria-current={watchActive ? "page" : undefined}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
            watchActive
              ? "border-primary text-foreground"
              : "border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground",
          )}
        >
          <Bookmark className="size-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Watchlist</span>
          <span className="sr-only sm:hidden">Watchlist</span>
        </Link>
        <button
          type="button"
          className="inline-flex size-9 items-center justify-center rounded-md border border-border text-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/40 lg:hidden"
          aria-expanded={menuOpen}
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X className="size-4" /> : <Menu className="size-4" />}
        </button>
      </div>

      {menuOpen ? (
        <nav className="absolute inset-x-0 top-full border-b border-border bg-background px-4 py-3 lg:hidden" aria-label="Primary">
          <div className="flex flex-col">
            {[...primaryLinks, ...moreLinks].map((link) => (
              <NavLink
                key={link.href}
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

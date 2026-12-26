"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

const links = [
  { href: "/", label: "Overview" },
  { href: "/companies", label: "Companies" },
  { href: "/method", label: "Method" },
];

function HeaderNav({ activePath }: { activePath: string | null }) {
  return (
    <nav className="flex items-center gap-1 text-sm">
      {links.map((link) => {
        const active =
          activePath != null &&
          (link.href === "/"
            ? activePath === "/" || activePath.startsWith("/categories/")
            : activePath === link.href || activePath.startsWith(`${link.href}/`));
        return (
          <Link
            key={link.href}
            href={link.href}
            className={
              active
                ? "rounded-md bg-muted px-2.5 py-1.5 font-medium text-foreground"
                : "rounded-md px-2.5 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            }
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}

function ActiveHeaderNav() {
  const pathname = usePathname();
  return <HeaderNav activePath={pathname} />;
}

export function SiteHeader() {
  return (
    <header className="border-b border-border/80 bg-[color-mix(in_oklch,var(--background),white_35%)]">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 sm:py-4">
        <Link href="/" className="min-w-0">
          <p className="whitespace-nowrap font-heading text-lg tracking-tight text-foreground">
            Congress Tracker
          </p>
          <p className="hidden truncate text-xs text-muted-foreground sm:block">
            Federal lobbying trends by technology category
          </p>
        </Link>
        <Suspense fallback={<HeaderNav activePath={null} />}>
          <ActiveHeaderNav />
        </Suspense>
      </div>
    </header>
  );
}

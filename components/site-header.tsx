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
    <nav className="flex items-center gap-3 text-sm font-semibold sm:gap-5">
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
                ? "border-b-2 border-foreground pb-1 text-foreground"
                : "border-b-2 border-transparent pb-1 text-muted-foreground hover:text-foreground"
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
    <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur">
      <div className="mx-auto flex w-full max-w-[1240px] items-end justify-between gap-3 px-4 py-3 sm:gap-4 sm:px-6">
        <Link href="/" className="min-w-0 shrink-0">
          <p className="font-heading text-base leading-none font-extrabold whitespace-nowrap text-foreground sm:text-[1.35rem]">
            Congress Tracker
          </p>
          <p className="mt-1 hidden text-xs text-muted-foreground sm:block">
            Federal lobbying desk
          </p>
        </Link>
        <Suspense fallback={<HeaderNav activePath={null} />}>
          <ActiveHeaderNav />
        </Suspense>
      </div>
    </header>
  );
}

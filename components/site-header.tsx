import Link from "next/link";

const links = [
  { href: "/", label: "Overview" },
  { href: "/method", label: "Method" },
];

export function SiteHeader() {
  return (
    <header className="border-b border-border/80 bg-[color-mix(in_oklch,var(--background),white_35%)]">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <Link href="/" className="min-w-0">
          <p className="font-heading text-lg tracking-tight text-foreground">Congress Tracker</p>
          <p className="truncate text-xs text-muted-foreground">
            Federal lobbying dollars by technology category
          </p>
        </Link>
        <nav className="flex items-center gap-1 text-sm">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-md px-2.5 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}

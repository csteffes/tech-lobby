"use client";

import { useState } from "react";
import Link from "next/link";
import logoManifest from "@/data/company-logos.json";
import { cn } from "cn";

const logos = logoManifest as Record<string, { domain: string | null; src: string }>;

const SIZE = {
  sm: "size-7 text-[10px]",
  md: "size-9 text-xs",
  lg: "size-14 text-lg",
} as const;

function initials(name: string): string {
  const words = name
    .replace(/&/g, " ")
    .replace(/[^A-Za-z0-9+ ]+/g, " ")
    .split(/\s+/)
    .filter((word) => word && !/^(the|of|and|inc|llc|corp|usa|us)$/i.test(word));
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] ?? ""}${words[1][0] ?? ""}`.toUpperCase();
}

type MarkProps = {
  name: string;
  size?: keyof typeof SIZE;
  className?: string;
};

export function CompanyLogo({ slug, ...props }: MarkProps & { slug: string }) {
  // Accrete’s verified mark is also used on the bill connections chart.
  const src = slug === "accrete-ai-government" ? "/logos/bill-accrete-ai-government.png" : logos[slug]?.src;
  return <OrganizationMark src={src} {...props} />;
}

export function OrganizationMark({
  src,
  name,
  size = "sm",
  className,
}: MarkProps & { src?: string }) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(src) && !failed;

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-white",
        SIZE[size],
        className,
      )}
      aria-hidden="true"
    >
      {showImage ? (
        // Let horizontal wordmarks use the width while retaining the inset for square icons.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          className="size-full object-contain px-px py-[3px]"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="font-semibold tracking-tight text-muted-foreground">{initials(name)}</span>
      )}
    </span>
  );
}

export function CompanyIdentity({
  slug,
  name,
  href,
  size = "sm",
  className,
  nameClassName,
}: {
  slug: string;
  name: string;
  href?: string;
  size?: keyof typeof SIZE;
  className?: string;
  nameClassName?: string;
}) {
  const label = href ? (
    <Link href={href} className={cn("min-w-0 font-medium text-foreground underline-offset-2 hover:underline", nameClassName)}>
      {name}
    </Link>
  ) : (
    <span className={cn("min-w-0 font-medium text-foreground", nameClassName)}>{name}</span>
  );

  return (
    <span className={cn("inline-flex max-w-full min-w-0 items-center gap-2", className)}>
      <CompanyLogo slug={slug} name={name} size={size} />
      {label}
    </span>
  );
}

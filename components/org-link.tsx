import Link from "next/link";
import { orgHref, orgName } from "@/lib/evidence";

export function OrgLink({ slug, className }: { slug: string; className?: string }) {
  const href = orgHref(slug);
  const name = orgName(slug);
  if (!href) return <span className={className}>{name}</span>;
  return (
    <Link href={href} className={className ?? "underline-offset-2 hover:underline"}>
      {name}
    </Link>
  );
}

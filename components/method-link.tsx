"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { withQuery } from "@/lib/query";

export function MethodLink() {
  const params = useSearchParams();
  const href = withQuery("/method", { period: params.get("period"), scope: params.get("scope") });
  return <Link href={href} className="underline underline-offset-2">Methodology</Link>;
}

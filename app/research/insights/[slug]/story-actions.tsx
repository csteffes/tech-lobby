"use client";

import { useState } from "react";
import { Check, Link2 } from "lucide-react";
import { FollowButton } from "@/components/follow-button";

export function StoryActions({ slug, title }: { slug: string; title: string }) {
  const [status, setStatus] = useState("Copy link");

  async function copy() {
    const href = new URL("/research/insights/" + slug, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(href);
      setStatus("Link copied");
      window.setTimeout(() => setStatus("Copy link"), 2500);
    } catch {
      setStatus("Copy from the address bar");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 [&_button]:min-h-10">
      <FollowButton kind="insight" slug={slug} name={title} />
      <button type="button" onClick={copy} aria-live="polite"
        className="inline-flex items-center gap-2 rounded-md border px-3 text-xs font-semibold hover:border-foreground/40">
        {status === "Link copied" ? <Check size={14} aria-hidden /> : <Link2 size={14} aria-hidden />}
        {status}
      </button>
    </div>
  );
}

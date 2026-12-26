import { formatDateShort } from "@/lib/format";
import { SourceLink } from "@/components/ui-bits";
import type { Source } from "@/lib/evidence";

export function Sources({ sources }: { sources: Source[] | undefined }) {
  if (!sources || sources.length === 0) return null;
  return (
    <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
      {sources.map((source, index) => (
        <SourceLink key={`${source.url}-${index}`} href={source.url}>
          {source.publisher ? `${source.publisher}: ` : ""}
          {source.title || "Source"}
          {source.date && source.date !== "unknown" ? ` (${formatDateShort(source.date)})` : ""}
        </SourceLink>
      ))}
    </p>
  );
}

export function Quote({ text, speaker }: { text: string | null | undefined; speaker?: string | null }) {
  if (!text) return null;
  return (
    <blockquote className="border-l-2 border-border pl-3 text-sm leading-6 text-foreground">
      &ldquo;{text}&rdquo;
      {speaker ? <span className="text-muted-foreground"> — {speaker}</span> : null}
    </blockquote>
  );
}

export function Confidence({ value }: { value: string }) {
  const label = value === "verified" ? "Primary source" : value === "reported" ? "News report" : value === "estimate" ? "Estimate" : value;
  return <span className="text-[11px] text-muted-foreground">{label}</span>;
}

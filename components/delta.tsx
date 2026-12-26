import { formatSignedPct } from "@/lib/format";
import { cn } from "cn";

export function Delta({
  pct,
  className,
  empty = "—",
}: {
  pct: number | null | undefined;
  className?: string;
  empty?: string;
}) {
  const text = formatSignedPct(pct);
  if (!text) return <span className={cn("text-muted-foreground", className)}>{empty}</span>;
  const rounded = Math.round(pct ?? 0);
  return (
    <span
      className={cn(
        "font-medium tabular-nums",
        rounded > 0 ? "text-positive" : rounded < 0 ? "text-negative" : "text-muted-foreground",
        className,
      )}
    >
      {text}
    </span>
  );
}

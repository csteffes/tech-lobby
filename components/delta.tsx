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
  return (
    <span className={cn("font-medium tabular-nums text-muted-foreground", className)}>
      {text}
    </span>
  );
}

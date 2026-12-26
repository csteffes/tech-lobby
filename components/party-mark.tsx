import { cn } from "cn";
import { partyKind, partyName } from "@/lib/party";

const DOT: Record<ReturnType<typeof partyKind>, string> = {
  democrat: "bg-party-democrat",
  republican: "bg-party-republican",
  independent: "bg-party-other",
  unknown: "bg-party-other",
};

export function PartyMark({
  party,
  decorative = false,
  className,
}: {
  party: string | null | undefined;
  decorative?: boolean;
  className?: string;
}) {
  const kind = partyKind(party);
  const label = partyName(party);
  return (
    <span
      role={decorative ? undefined : "img"}
      aria-hidden={decorative ? true : undefined}
      aria-label={decorative ? undefined : label}
      title={decorative ? undefined : label}
      className={cn("inline-block size-2 shrink-0 rounded-full", DOT[kind], className)}
    />
  );
}

export function PartyLegend() {
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        <PartyMark party="Democrat" decorative />
        Democrat
      </span>
      <span className="inline-flex items-center gap-1.5">
        <PartyMark party="Republican" decorative />
        Republican
      </span>
      <span className="inline-flex items-center gap-1.5">
        <PartyMark party="Independent" decorative />
        Independent
      </span>
    </p>
  );
}

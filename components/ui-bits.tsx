import Link from "next/link";
import { cn } from "cn";

export function PageHeading({
  eyebrow,
  title,
  children,
}: {
  eyebrow?: string;
  title: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <section className="max-w-3xl space-y-3">
      {eyebrow ? <p className="text-sm font-semibold text-muted-foreground">{eyebrow}</p> : null}
      <h1 className="font-heading text-[2rem] leading-[1.02] font-extrabold sm:text-[2.75rem]">{title}</h1>
      {children ? <div className="text-[15px] leading-6 text-muted-foreground">{children}</div> : null}
    </section>
  );
}

export function Stat({
  label,
  value,
  note,
  href,
}: {
  label: string;
  value: React.ReactNode;
  note?: React.ReactNode;
  href?: string;
}) {
  const body = (
    <>
      <p className="text-xs text-muted-foreground sm:text-sm">{label}</p>
      <p className="mt-1 font-heading text-2xl font-extrabold wrap-anywhere tabular-nums sm:text-3xl">{value}</p>
      {note ? <p className="mt-1 text-xs leading-4 text-muted-foreground">{note}</p> : null}
    </>
  );
  const className = "border-t border-border pt-3";
  return href ? (
    <Link href={href} className={cn(className, "block hover:border-foreground/30")}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

export function SourceLink({ href, children }: { href: string; children?: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-primary underline decoration-primary/40 underline-offset-[3px] hover:decoration-current"
    >
      {children ?? "Source"}
    </a>
  );
}

export function Pill({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "good" | "bad" | "info" }) {
  const tones = {
    neutral: "text-muted-foreground",
    good: "text-primary",
    bad: "text-foreground",
    info: "text-primary",
  } as const;
  return (
    <span className={cn("inline-flex max-w-full items-center text-xs font-semibold whitespace-normal", tones[tone])}>
      {children}
    </span>
  );
}

export function StagePill({ stage }: { stage: string }) {
  const labels: Record<string, string> = {
    introduced: "Introduced",
    reported: "Out of committee",
    "passed-house": "Passed House",
    "passed-senate": "Passed Senate",
    "passed-both": "Passed both chambers",
    "to-president": "Sent to the President",
    vetoed: "Vetoed",
    law: "Became law",
  };
  const tone = stage === "law" ? "good" : stage === "vetoed" ? "bad" : stage === "introduced" ? "neutral" : "info";
  return <Pill tone={tone}>{labels[stage] ?? stage}</Pill>;
}

export function EmptyNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">{children}</p>
  );
}

/** Word-level diff. Legislation is public text, so full passages can be shown. */
export function diffWords(before: string, after: string): { kind: "same" | "added" | "removed"; text: string }[] {
  const a = before.split(/(\s+)/).filter(Boolean);
  const b = after.split(/(\s+)/).filter(Boolean);
  if (a.length * b.length > 4_000_000) {
    return [
      { kind: "removed", text: before },
      { kind: "added", text: after },
    ];
  }
  const table: Uint16Array[] = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const out: { kind: "same" | "added" | "removed"; text: string }[] = [];
  const push = (kind: "same" | "added" | "removed", text: string) => {
    const last = out[out.length - 1];
    if (last && last.kind === kind) last.text += text;
    else out.push({ kind, text });
  };
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      push("same", a[i]);
      i++;
      j++;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      push("removed", a[i]);
      i++;
    } else {
      push("added", b[j]);
      j++;
    }
  }
  while (i < a.length) push("removed", a[i++]);
  while (j < b.length) push("added", b[j++]);
  return out;
}

type TextVersion = {
  label: string;
  date?: string | null;
  text: string | null;
  source?: { url: string; title?: string; publisher?: string };
};

export function TextDiff({
  before,
  after,
  highlight = true,
}: {
  before: TextVersion;
  after: TextVersion;
  highlight?: boolean;
}) {
  const parts = highlight && before.text && after.text ? diffWords(before.text, after.text) : [];
  // Unrelated passages and the long-text fallback have no reliable shared words.
  const comparable = parts.some((part) => part.kind === "same" && /\w/.test(part.text));
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {[before, after].map((side, index) => (
        <div key={index} className="min-w-0 space-y-2 border-t border-border pt-3 [overflow-wrap:anywhere]">
          <p className="text-sm font-semibold">{side.label}</p>
          <p className="text-xs leading-5 text-muted-foreground">
            {side.date && side.date !== "unknown" ? side.date : "Date unavailable"}
            {side.source ? (
              <> · <SourceLink href={side.source.url}>{side.source.title || side.source.publisher || "Source"}</SourceLink></>
            ) : null}
          </p>
          {side.text ? (
            <p className="text-sm leading-6 whitespace-pre-wrap">
              {comparable ? parts.map((part, i) => {
                if (part.kind === "same") return part.text;
                if (part.kind === (index === 0 ? "added" : "removed")) return null;
                return (
                  <mark key={i} className={index === 0 ? "bg-muted text-foreground" : "bg-primary/15 text-foreground"}>
                    {part.text}
                  </mark>
                );
              }) : side.text}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">No corresponding passage in this version.</p>
          )}
        </div>
      ))}
    </div>
  );
}

import { io } from "next/cache";
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { feedDate, feedHref, feedItems, kindLabel } from "@/lib/feed";

// Anchor the seven days to the newest dated record. Month-only sources
// cannot reliably be assigned to a week. Prefer distinct bills and topics.
export async function WeeklyBrief() {
  await io();
  const dated = feedItems().filter(item => /^\d{4}-\d{2}-\d{2}$/.test(item.date));
  const end = dated[0]?.date;
  if (!end) return null;
  const start = new Date(Date.parse(end) - 6 * 86_400_000).toISOString().slice(0, 10);
  const seen = new Set<string>();
  const stories = dated.filter(item => {
    if (item.date < start || seen.size === 3) return false;
    const key = item.legislation?.slug || item.reference || item.title;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return (
    <details id="weekly-heading" className="group/brief mt-3 scroll-mt-20 border-y">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 py-2 [&::-webkit-details-marker]:hidden">
        <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-sm font-semibold">Weekly highlights</span>
          <span className="text-xs text-muted-foreground">
            <time dateTime={start}>{feedDate(start, start.slice(0, 4) === end.slice(0, 4))}</time>
            {" – "}<time dateTime={end}>{feedDate(end)}</time>
          </span>
        </span>
        <ChevronDown aria-hidden size={16} className="shrink-0 text-primary group-open/brief:rotate-180" />
      </summary>
      <ul className="divide-y border-t">
        {stories.map(item => (
          <li key={item.id}>
            <Link className="group grid gap-x-4 gap-y-1 py-3 sm:grid-cols-[12rem_1fr]" href={feedHref(item.id)}>
              <span className="flex flex-wrap items-baseline gap-x-1.5 text-xs leading-5 text-muted-foreground">
                <time dateTime={item.date}>{feedDate(item.date, true)}</time>
                <span aria-hidden>·</span>{item.legislation?.label || item.reference || kindLabel(item.kind)}
                {item.status === "Reported" && <span>· Reported</span>}
              </span>
              <span className="text-sm leading-5 font-semibold text-pretty group-hover:text-primary">{item.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}

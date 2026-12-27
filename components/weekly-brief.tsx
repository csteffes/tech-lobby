import { io } from "next/cache";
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
    <section className="mt-7" aria-labelledby="weekly-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b pb-3">
        <h2 id="weekly-heading" className="home-heading">What changed this week</h2>
        <span className="text-xs text-muted-foreground">{feedDate(start, start.slice(0, 4) === end.slice(0, 4))} – {feedDate(end)}</span>
      </div>
      <ul className="grid divide-y border-b md:grid-cols-3 md:divide-x md:divide-y-0 md:py-4">
        {stories.map(item => (
          <li key={item.id} className="py-3 first:pl-0 last:pr-0 md:px-5 md:py-0">
            <Link className="group block" href={feedHref(item.id)}>
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                <time dateTime={item.date}>{feedDate(item.date, true)}</time>
                <span aria-hidden>·</span>{item.legislation?.label || item.reference || kindLabel(item.kind)}
                {item.status === "Reported" && <span>· Reported</span>}
              </span>
              <span className="mt-1.5 block font-heading text-base leading-snug font-bold tracking-[-0.025em] text-pretty group-hover:text-primary">{item.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

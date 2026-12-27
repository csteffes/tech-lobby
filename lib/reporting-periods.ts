/** Compare calendar quarters, never adjacent positions in an incomplete export. */
type Quarter = { id: string; provisional?: boolean };

function ordinal(id: string) {
  const match = /^(\d{4})-q([1-4])$/.exec(id);
  return match ? Number(match[1]) * 4 + Number(match[2]) : NaN;
}

export function closedWindow<T extends Quarter>(periods: T[], id: string, size: number): T[] {
  const end = periods.findIndex((p) => p.id === id) + 1;
  if (size < 1 || end < size) return [];
  const selected = periods.slice(end - size, end);
  return selected.every((p, i) => !p.provisional && ordinal(p.id) === ordinal(id) - size + 1 + i)
    ? selected : [];
}

const eastern = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });

export function deadlineClosed(close: string, time: string | null | undefined, now: Date) {
  if (time && /(?:Z|[+-]\d\d:\d\d)$/.test(time) && Number.isFinite(Date.parse(time))) {
    return now.getTime() >= Date.parse(time);
  }
  const parts = eastern.formatToParts(now);
  return close < ["year", "month", "day"].map(k => parts.find(p => p.type === k)?.value).join("-");
}

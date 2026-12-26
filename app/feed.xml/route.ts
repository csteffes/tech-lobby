import { feedItems } from "@/lib/feed";

function escape(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export async function GET(request: Request) {
  const origin = new URL(request.url).origin;
  const items = feedItems().slice(0, 60);
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>Congress Tracker</title>
<link>${origin}/feed</link>
<description>AI lobbying filings, campaign money, bills and federal actions.</description>
${items
  .map(
    (item) => `<item><title>${escape(item.title)}</title><link>${origin}/feed/${encodeURIComponent(item.id)}</link><guid>${escape(item.id)}</guid><pubDate>${new Date(`${item.date}T12:00:00Z`).toUTCString()}</pubDate><description>${escape(`${item.summary} Why it matters: ${item.why} Source: ${item.source.url}`)}</description></item>`,
  )
  .join("\n")}
</channel></rss>`;
  return new Response(body, { headers: { "content-type": "application/rss+xml; charset=utf-8" } });
}

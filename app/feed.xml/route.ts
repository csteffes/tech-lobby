import { feedItems, feedHref, type FeedItem } from "@/lib/feed";

function escape(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function entry(origin: string, item: FeedItem) {
  const link = escape(origin + feedHref(item.id));
  // RSS requires a complete date. Omit pubDate on month-only records.
  const date = item.date.length === 10
    ? "<pubDate>" + new Date(item.date + "T12:00:00Z").toUTCString() + "</pubDate>" : "";
  const description = [item.date, item.reference, item.status, item.summary, ...item.details,
    ...item.sources.map((source) => source.label + " " + source.url)].filter(Boolean).join("\n");
  return "<item><title>" + escape(item.title) + "</title><link>" + link +
    "</link><guid isPermaLink=\"false\">" + escape(item.id) + "</guid>" + date +
    "<description>" + escape(description) + "</description></item>";
}

export async function GET(request: Request) {
  const origin = new URL(request.url).origin;
  const items = feedItems().slice(0, 60);
  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0"><channel><title>Lobbied · AI policy feed</title>',
    "<link>" + escape(origin) + "/feed</link>",
    "<description>The latest 60 AI policy updates, including lobbying, campaign money and federal actions.</description>",
    ...items.map((item) => entry(origin, item)),
    "</channel></rss>",
  ].join("\n");
  return new Response(body, { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } });
}

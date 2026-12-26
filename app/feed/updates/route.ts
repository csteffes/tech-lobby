import { feedPage } from "@/lib/feed";
import { feedKinds } from "@/lib/feed-display";

// A watchlist query contains only the selected identifiers. Never cache personal results.
export async function POST(request: Request) {
  const data = await request.json().catch(() => null);
  const { q = "", kind = "", offset = 0, following } = data ?? {};
  if (!data || typeof data !== "object" || Array.isArray(data) ||
    typeof q !== "string" || q.length > 300 ||
    typeof kind !== "string" || (kind && !Object.hasOwn(feedKinds, kind)) ||
    !Number.isSafeInteger(offset) || offset < 0 ||
    (following !== undefined && (!Array.isArray(following) || following.length > 5000 ||
      !following.every((key) => typeof key === "string" && /^(org|person|bill|provision|issue):[\w-]{1,180}$/.test(key))))) {
    return new Response("Invalid feed request", { status: 400 });
  }
  return Response.json(feedPage({ q, kind, offset, following }), {
    headers: { "Cache-Control": "private, no-store" },
  });
}

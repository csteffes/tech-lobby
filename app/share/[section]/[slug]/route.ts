import { researchCard } from "@/lib/research-card";
import { shareCard } from "@/lib/share-card";
import { renderShareImage } from "@/lib/share-image";

export async function GET(_request: Request, context: { params: Promise<{ section: string; slug: string }> }) {
  const { section, slug } = await context.params;
  const key = slug.slice(0, -4);
  const card = slug.endsWith(".jpg") && (shareCard(section, key) ?? researchCard(section, key));
  if (!card) return new Response(null, { status: 404 });

  const image = await renderShareImage(card);
  return new Response(new Uint8Array(image), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
    },
  });
}

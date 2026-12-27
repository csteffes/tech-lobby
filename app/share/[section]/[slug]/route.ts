import { NextResponse } from "next/server";
import { researchCard } from "@/lib/research-card";
import { shareCard } from "@/lib/share-card";
import { sitePreview } from "@/lib/site-preview";

// Previously shared links can still request the original record-specific image URL.
export async function GET(request: Request, context: { params: Promise<{ section: string; slug: string }> }) {
  const { section, slug } = await context.params;
  const key = slug.slice(0, -4);
  const card = slug.endsWith(".jpg") && (shareCard(section, key) ?? researchCard(section, key));
  if (!card) return new Response(null, { status: 404 });

  return NextResponse.redirect(new URL(sitePreview.url, request.url));
}

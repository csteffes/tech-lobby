import release from "@/data/release.json";

export function GET() {
  return Response.json(release, { headers: { "Cache-Control": "no-cache" } });
}

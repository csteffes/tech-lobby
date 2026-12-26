import { ImageResponse } from "next/og";
import { feedItems, kindLabel } from "@/lib/feed";

export const alt = "Congress Tracker";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = feedItems().find((entry) => entry.id === decodeURIComponent(id));
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#ffffff", padding: 64, color: "#111318" }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 28, color: "#646a74" }}>
          <span style={{ fontWeight: 700, color: "#111318" }}>Congress Tracker</span>
          <span>{item ? `${kindLabel(item.kind)} · ${item.date}` : ""}</span>
        </div>
        <div style={{ display: "flex", fontSize: 60, fontWeight: 800, lineHeight: 1.1 }}>{item ? item.title.slice(0, 160) : "AI lobbying and political influence"}</div>
        <div style={{ display: "flex", fontSize: 26, color: "#646a74" }}>lobbied.org · every figure linked to its official record</div>
      </div>
    ),
    size,
  );
}

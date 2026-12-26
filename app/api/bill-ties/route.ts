import { billBySlug } from "@/lib/congress";
import { billTies } from "@/lib/bill-ties";

// Load detailed receipts and filing links only when a reader opens a row.
export function GET(request: Request) {
  const bill = billBySlug(new URL(request.url).searchParams.get("bill") ?? "");
  if (!bill) return Response.json({ error: "Unknown bill" }, { status: 404 });
  return Response.json(billTies(bill));
}

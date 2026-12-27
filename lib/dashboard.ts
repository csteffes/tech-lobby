import type { IndependentExpenditure } from "@/lib/fec";

export function isStandaloneBill(bill: { type: string; vehicle?: boolean; scope?: string }) {
  return bill.scope !== "provision" && !bill.vehicle && (bill.type === "hr" || bill.type === "s");
}

type Measure = {
  type: string;
  vehicle?: boolean;
  scope?: string;
  sponsor: string | null;
  cosponsors: { id: string }[];
};

export function sponsorshipCounts(bills: Measure[]) {
  const sponsored = new Map<string, number>();
  const participants = new Set<string>();
  for (const bill of bills) {
    if (!isStandaloneBill(bill)) continue;
    if (bill.sponsor) {
      sponsored.set(bill.sponsor, (sponsored.get(bill.sponsor) ?? 0) + 1);
      participants.add(bill.sponsor);
    }
    for (const member of bill.cosponsors) participants.add(member.id);
  }
  return { sponsored, participants };
}

export function participation(people: { participates: boolean }[]) {
  const count = people.filter((p) => p.participates).length;
  const total = people.length;
  return {
    count, total,
    percent: total ? Math.round(count / total * 100) + "%" : "—",
    detail: total ? `${count} of ${total} members` : "No matching members",
  };
}

type BillRecord = { stage: string; clientCount: number; carriedInto: string[] };
export function matchesBillActivity(row: BillRecord, filter: string) {
  switch (filter) {
    case "default": return row.clientCount > 0 || row.stage !== "introduced";
    case "moved": return row.stage !== "introduced";
    case "passed": return row.stage.startsWith("passed") || ["law", "vetoed", "to-president"].includes(row.stage);
    case "lobbied": return row.clientCount > 0;
    case "carried": return row.carriedInto.length > 0;
    default: return true;
  }
}

export type SpendingRow = Pick<IndependentExpenditure,
  "candidateId" | "committee" | "party" | "side" | "amount" | "sourceUrl"> & {
  name: string;
  seat: string;
  committeeName: string;
  member?: { slug: string; id: string };
};

export function candidateKey(row: SpendingRow) {
  return row.candidateId ?? `${row.name}-${row.seat}`;
}

// Count each amended, itemized record once. A candidate can have spending
// on both sides and from several committees. Never net the two sides.
export function spendingSummary(rows: SpendingRow[]) {
  const byCandidate = new Map<string, { row: SpendingRow; support: number; oppose: number; total: number }>();
  const totals = { support: 0, oppose: 0 };
  for (const row of rows) {
    const key = candidateKey(row);
    const item = byCandidate.get(key) ?? { row, support: 0, oppose: 0, total: 0 };
    const cents = Math.round(row.amount * 100);
    totals[row.side] += cents;
    item[row.side] += cents;
    item.total += cents;
    byCandidate.set(key, item);
  }
  return {
    total: (totals.support + totals.oppose) / 100,
    support: totals.support / 100,
    oppose: totals.oppose / 100,
    candidates: [...byCandidate.values()].sort((a, b) => b.total - a.total)
      .map(({ row, support, oppose, total }) => ({ row, support: support / 100, oppose: oppose / 100, total: total / 100 })),
  };
}

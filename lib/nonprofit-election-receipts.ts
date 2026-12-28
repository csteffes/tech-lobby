import records from "@/data/nonprofit-election.json";
import type { SuperPacReceipt } from "@/lib/fec";

export const electionCycle = records.cycle;
export const publicFirstReceipts = records.receipts.filter((row) => !row.donorCommittee);
export const publicFirstTransfers = records.receipts.filter((row) => row.donorCommittee === "C00930503");

export function totalReceipts(rows: typeof records.receipts) {
  return rows.reduce((sum, row) => sum + Math.round(row.amount * 100), 0) / 100;
}

function receiptUrl(committeeId: string, transfer: boolean) {
  const filter = transfer ? "contributor_id=C00930503" : "contributor_name=PUBLIC+FIRST+ACTION";
  return `https://www.fec.gov/data/receipts/?committee_id=${committeeId}&two_year_transaction_period=${electionCycle}&${filter}`;
}

/** Replace only reviewed payer/recipient pairs. The two legally distinct
 * payers appear under several spellings in the bulk receipt extracts. */
export function reviewedSuperPacReceipts(rows: SuperPacReceipt[], cycle = electionCycle): SuperPacReceipt[] {
  // Current Schedule A ledgers already use amended filings for every payer,
  // including the line 12 transfers missing from bulk and API extracts.
  // Only historical bulk snapshots need the previous image-based merge.
  if (cycle !== electionCycle || rows.some((row) => row.reports?.length)) return rows;
  const committees = new Map(rows.map((row) => [row.committeeId, row.committee]));
  const reviewed = new Set(records.receipts.map((row) => row.recipientId));
  const result = rows.filter((row) => {
    if (!reviewed.has(row.committeeId) || row.kind === "individual") return true;
    // A name alone cannot establish a match. Verify the recipient and source
    // image on a bulk row, or the exact filter used by a previous merge.
    const payer = row.contributor.toUpperCase().replace(/[^A-Z]/g, "");
    const action = payer === "PUBLICFIRSTACTION" || payer === "PUBLICFIRSTACTIONINC";
    const transfer = row.contributorId === "C00930503" || row.fromEntity === "public-first-pac" || payer === "PUBLICFIRST";
    if (!action && !transfer) return true;
    const source = action ? publicFirstReceipts : publicFirstTransfers;
    const imageMatch = source.some((r) => "image" in r && r.recipientId === row.committeeId && row.sourceUrl.endsWith("?" + r.image));
    return !(transfer && row.contributorId === "C00930503") && !imageMatch && row.sourceUrl !== receiptUrl(row.committeeId, transfer);
  });
  for (const committeeId of reviewed) {
    const committee = committees.get(committeeId);
    if (!committee) continue;
    for (const source of [publicFirstReceipts, publicFirstTransfers]) {
      const matches = source.filter((row) => row.recipientId === committeeId);
      if (!matches.length) continue;
      const transfer = Boolean(matches[0].donorCommittee);
      result.push({
        committeeId, committee,
        contributor: transfer ? "Public First" : "Public First Action",
        kind: transfer ? "tracked-committee" : "organization",
        contributorId: transfer ? "C00930503" : null,
        fromEntity: transfer ? "public-first-pac" : null,
        employer: null,
        amount: totalReceipts(matches), count: matches.length,
        last: matches.map((r) => r.date).sort().at(-1) ?? null,
        sourceUrl: receiptUrl(committeeId, transfer),
      });
    }
  }
  return result.sort((a, b) => b.amount - a.amount);
}

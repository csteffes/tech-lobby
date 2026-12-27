import { legislators, type Legislator } from "@/lib/congress";
import { fec, type EmployerReceipt } from "@/lib/fec";

// Self-reported employment is a separate view of personal giving. It can
// overlap tracked executive gifts and must never enter the PAC/exec sum.
type Row = { member: Legislator; entity: string; amount: number; receipts: EmployerReceipt[] };
const byId = new Map(legislators.flatMap(member => member.fec.map(id => [id, member] as const)));
const groups = new Map<string, Row>();
const other = new Map<string, EmployerReceipt[]>();
for (const receipt of fec.employerCampaigns) {
  const member = byId.get(receipt.candidateId);
  if (!member?.current) {
    const list = other.get(receipt.entity) ?? [];
    list.push(receipt);
    other.set(receipt.entity, list);
    continue;
  }
  const key = receipt.entity + "/" + member.id;
  const row: Row = groups.get(key) ?? { member, entity: receipt.entity, amount: 0, receipts: [] };
  row.receipts.push(receipt);
  row.amount = (Math.round(row.amount * 100) + Math.round(receipt.amount * 100)) / 100;
  groups.set(key, row);
}
const rows = [...groups.values()].sort((a, b) => b.amount - a.amount ||
  a.member.last.localeCompare(b.member.last, "en") || a.member.name.localeCompare(b.member.name, "en"));

export function employerRecipients(entity: string) {
  const matches = rows.filter(row => row.entity === entity);
  const cutoff = matches[4]?.amount ?? 0;
  let rank = 1;
  const top = matches.filter(row => row.amount >= cutoff).map((row, i) => {
    if (i && matches[i - 1].amount !== row.amount) rank = i + 1;
    const tied = matches[i - 1]?.amount === row.amount || matches[i + 1]?.amount === row.amount;
    return { ...row, rank, tied };
  });
  return { top, count: matches.length, other: other.get(entity) ?? [] };
}

export function employersForMember(memberId: string) {
  return rows.filter(row => row.member.id === memberId);
}

export function employerSource(receipt: EmployerReceipt, employer: string) {
  const query = new URLSearchParams({
    committee_id: receipt.committeeId, two_year_transaction_period: String(fec.cycle),
    min_date: "01/01/" + (fec.cycle - 1), max_date: "12/31/" + fec.cycle,
    contributor_employer: employer,
  });
  return "https://www.fec.gov/data/receipts/?" + query;
}

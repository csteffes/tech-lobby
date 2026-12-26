export type PartyKind = "democrat" | "republican" | "independent" | "unknown";

export function partyKind(party: string | null | undefined): PartyKind {
  if (!party) return "unknown";
  const value = party.trim().toLowerCase();
  if (!value) return "unknown";
  if (value.startsWith("democrat") || value === "dem" || value === "d") return "democrat";
  if (value.startsWith("republican") || value === "rep" || value === "r") return "republican";
  if (value.startsWith("independent") || value === "ind" || value === "i") return "independent";
  return "unknown";
}

export function partyName(party: string | null | undefined): string {
  const kind = partyKind(party);
  if (kind === "democrat") return "Democrat";
  if (kind === "republican") return "Republican";
  if (kind === "independent") return "Independent";
  return "Party not listed";
}

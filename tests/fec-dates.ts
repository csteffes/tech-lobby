import roster from "../data/legislators.json";
import { legislators } from "../lib/congress";
import { fec } from "../lib/fec";

// Reconstruct the roster behind the original examples. Elected replacements and
// retirements change today's leaders independently of historical amendments.
export const decemberIds = new Set(roster.filter(m =>
  m.terms.some(t => t.start <= "2026-12-26" && t.end > "2026-12-26")).map(m => m.id));
export const decemberMembers = legislators.filter(m => decemberIds.has(m.id));
export const decemberChecks = fec.cycle === 2026 && fec.bulkDates["pas226.zip"] === "2026-12-20"
  && fec.bulkDates["indiv26.zip"] === "2026-12-20";
export const decemberReports = decemberChecks && fec.bulkDates["webk26.zip"] === "2026-12-26";

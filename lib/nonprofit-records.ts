import { formatMoney } from "@/lib/format";
import { giftsForNonprofit, type NonprofitGift } from "@/lib/nonprofit-gifts";
import { nonprofitLobbyingFor, type NonprofitFiling } from "@/lib/nonprofit-lobbying";
import { reportYear, reportingYears, type ReportYear } from "@/lib/nonprofits";

export function giftValue(gift: NonprofitGift) {
  if (gift.amountKind === "exact" && gift.amount != null) return formatMoney(gift.amount);
  if (gift.amountKind === "lower-bound" && gift.minimum != null) return formatMoney(gift.minimum) + " or more";
  if (gift.amountKind === "range" && gift.minimum != null && gift.maximum != null)
    return formatMoney(gift.minimum) + "–" + formatMoney(gift.maximum);
  return "Amount undisclosed";
}

export const giftStatus = {
  received: "Received", listed: "Listed supporter", announced: "Announced",
  committed: "Committed", paid: "Paid",
};

export function giftDate(date: string | null) {
  if (!date) return "Date undisclosed";
  const [year, month, day] = date.split("-");
  if (!month) return year;
  return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day || 1)))
    .toLocaleDateString("en-US", {
      month: "short", year: "numeric", day: day ? "numeric" : undefined, timeZone: "UTC",
    });
}

export function quarterName(periodId: string) {
  return periodId.replace(/^(\d{4})-q([1-4])$/, "Q$2 $1");
}

export function filingValue(filing: NonprofitFiling) {
  return filing.amount == null ? filing.amountNote || "Amount undisclosed" : formatMoney(filing.amount);
}

// Do not promote a listing, range, commitment, or announcement into a paid gift.
// Keeping the original records separate also avoids adding outside fees to client expenses.
export function groupGifts(gifts: NonprofitGift[], year: ReportYear) {
  const current: NonprofitGift[] = [], history: NonprofitGift[] = [], undated: NonprofitGift[] = [];
  const start = year ?? reportingYears[0];
  for (const gift of [...gifts].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))) {
    if (!gift.date) {
      if (gift.periodLabel === "2025–26" && !year) current.push(gift);
      else if (gift.periodLabel === "2024–25") history.push(gift);
      else undated.push(gift);
    }
    else if (gift.date.slice(0, 4) < start) history.push(gift);
    else if (reportYear(gift.date.slice(0, 4)) && (!year || gift.date.startsWith(year))) current.push(gift);
  }
  return { current, history, undated };
}

export function nonprofitRecords(slug: string, year: ReportYear) {
  const gifts = groupGifts(giftsForNonprofit(slug), year);
  const filings = nonprofitLobbyingFor(slug)
    .filter((f) => reportYear(f.periodId.slice(0, 4)) && (!year || f.periodId.startsWith(year)))
    .sort((a, b) => b.periodId.localeCompare(a.periodId) || a.amountKind.localeCompare(b.amountKind)
      || (b.amount ?? -1) - (a.amount ?? -1) || b.posted.localeCompare(a.posted));
  return { ...gifts, ai: filings.filter((f) => f.ai), other: filings.filter((f) => !f.ai) };
}

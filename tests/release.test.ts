import assert from "node:assert/strict";
import test from "node:test";
import { closedWindow, deadlineClosed } from "../lib/reporting-periods";
import { periodsComparable } from "../lib/comparability";
import { correction } from "../components/retired-profile";
import { firmBySlug } from "../lib/firms";
import { companyBySlug } from "../lib/snapshot";
import { giftsForNonprofit } from "../lib/nonprofit-gifts";
import sources from "../data/public-records.json";
import returns from "../data/tax-returns.json";

test("rolling windows need consecutive validated quarters, including the ninth quarter", () => {
  const periods = Array.from({length: 9}, (_, i) => ({id: (2025 + Math.floor(i / 4)) + "-q" + (i % 4 + 1)}));
  for (const end of [4, 7, 8, 9]) {
    const rows = periods.slice(0, end);
    assert.equal(closedWindow(rows, rows.at(-1)!.id, 4).length, 4);
    assert.deepEqual(closedWindow(rows, rows.at(-1)!.id, 8), end >= 8 ? rows.slice(-8) : []);
  }
  assert.deepEqual(closedWindow(periods.filter(p => p.id !== "2026-q2"), "2027-q1", 8), []);
  assert.deepEqual(closedWindow(periods.map(p => ({...p, provisional: p.id === "2026-q4"})), "2027-q1", 4), []);
  const base = {basis: "expenses", amount: 100} as const;
  assert.equal(periodsComparable(base, {...base, amount: 0, countedFilings: 0}), false);
  assert.equal(periodsComparable(base, {...base, amount: 0, countedFilings: 1}), true);
});

test("comment periods observe Eastern midnight and explicit agency cutoff times", () => {
  assert.equal(deadlineClosed("2027-01-19", null, new Date("2027-01-20T04:59Z")), false);
  assert.equal(deadlineClosed("2027-01-19", null, new Date("2027-01-20T05:00Z")), true);
  assert.equal(deadlineClosed("2027-01-19", "2027-01-19T10:00:00-05:00", new Date("2027-01-19T15:00Z")), true);
  assert.equal(deadlineClosed("2027-07-19", null, new Date("2027-07-20T04:00Z")), true);
});

test("registration-only links retain evidence without reentering the rankings", () => {
  if (!firmBySlug("ejk-llc")) assert.equal(correction("firms", "ejk-llc")?.records[0].houseDocument, "301845047");
  if (!companyBySlug("workiva")) assert.equal(correction("companies", "workiva")?.records[0].houseDocument, "301872083");
});

test("agency documents and annual tax records stay distinct from lobbying attribution", () => {
  assert.ok(sources.submissions.records.every(r => r.sector !== "Individual"));
  assert.equal(new Set(sources.submissions.records.map(r => r.id)).size, sources.submissions.records.length);
  assert.equal(sources.submissions.records.find(r => r.name.includes("PhRMA"))?.id, "PhRMA-AI-RFI-2025");
  assert.equal(sources.submissions.records.find(r => r.id === "AI-RFI-2025-1344")?.name, "Wiley");
  assert.equal(sources.submissions.records.filter(r => r.name === "Pair Team").length, 1);
  assert.ok(!sources.submissions.records.some(r => r.id === "Nathan-Favini-AI-RFI-2025"));
  assert.equal(sources.meetings.records.find(m => m.id === "813873")?.client.toLowerCase(), "nvidia");
  assert.equal(new Set(returns.records.map(r => r.ein)).size, 5);
  assert.equal(returns.records.find(r => r.objectId === "202533149349301903")?.ein, "522336690");
  const grant = giftsForNonprofit("code-org").find(g => g.id === "code-org-gates-2017");
  assert.equal(grant?.amount, 4_000_000);
  assert.equal(grant?.status, "committed");
});

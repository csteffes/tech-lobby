import { decemberReports } from "./fec-dates";
import assert from "node:assert/strict";
import { test } from "node:test";
import displayNames from "../data/company-display-names.json";
import { fec, networkTotals, employerName, entityName } from "../lib/fec";
import { snapshot, companyBySlug } from "../lib/snapshot";
import { isOutsideFirmFiling } from "../lib/firms";
import { firmWord } from "../lib/firm-name";
import { researchCard, researchMetadata } from "../lib/research-card";
import { feedItems } from "../lib/feed";
import { trendBoard } from "../lib/trends";
import { directoryFilters, directoryRows } from "../lib/directory";

test("Q3 issue matches appear in the excerpts and self-filers stay out of firm rankings", () => {
  const latest = snapshot.filings.filter(row => row.periodId === "2026-q3");
  assert.equal(latest.length, snapshot.totalsByScope.all.find(t => t.periodId === "2026-q3")!.filingCount);
  assert.equal(latest.find(f => f.uuid === "90de8d9f-7c60-425b-9ea9-035418a55e84")?.amount, 5_810_000);
  assert.equal(latest.find(f => f.uuid === "1ad9d081-53b6-4730-9b34-20c056adeac7")?.amount, 4_570_000);
  for (const row of latest) {
    assert.ok(row.matchedPhrase && row.excerpt.includes(row.matchedPhrase), row.uuid);
    if (row.selfFiled) assert.ok(!isOutsideFirmFiling(row));
  }
  assert.equal(companyBySlug("bsa-the-software-alliance")?.byPeriod["2026-q3"]?.amount, 430000);
  assert.equal(companyBySlug("software-information-industry-association-siia")?.byPeriod["2026-q3"]?.amount, 1424847);
  for (const old of ["siia", "bsa-business-software-alliance", "american-society-of-composers-authors-and-publishers"]) {
    assert.ok(!snapshot.companies.some(c => c.slug === old));
  }
});

test("the long window in Trends covers the same filers and dollars as the directory", () => {
  for (const chamber of ["congress", "any", "house", "senate"] as const) {
    const rows = directoryRows(directoryFilters({ scope: "tech-company", period: "2026-q3", chamber, window: "all" }));
    const board = trendBoard("tech-company", "all", "2026-q3", chamber);
    assert.equal(board.movers.length, rows.length);
    assert.equal(board.amount.toFixed(2), rows.reduce((n, row) => n + row.amount, 0).toFixed(2));
    assert.equal(board.clients, rows.filter(row => row.amount > 0).length);
  }
});

test("tracked committee transfers and closing balances reconcile separately from spending", () => {
  const totals = networkTotals();
  const receipts = fec.superPacReceipts.filter(r => r.contributorId === "C00916114");
  assert.ok(receipts.every(r => r.kind === "tracked-committee" && r.fromEntity === "leading-the-future"));
  assert.equal(totals.itemized, totals.reported);
  assert.equal(Math.round(totals.transfers * 100), fec.superPacReceipts
    .filter(row => row.kind === "tracked-committee").reduce((sum, row) => sum + Math.round(row.amount * 100), 0));
  if (decemberReports) {
    assert.equal(receipts.reduce((n, r) => n + r.count, 0), 11);
    assert.equal(receipts.reduce((n, r) => n + r.amount, 0), 47000000);
    assert.equal(totals.outsideReceipts, 104515602.67);
    assert.equal(totals.transfers, 51349000);
    assert.equal(totals.reported, 61456332.98);
    const leading = fec.superPacs.find(p => p.committeeId === "C00916114")!;
    assert.equal(leading.cashOnHand, 23746169.32);
    assert.equal(leading.disbursements, 52275749.76);
    assert.equal(fec.superPacs.reduce((n, r) => n + Math.round(r.cashOnHand! * 100), 0), 2925331420);
  }
  assert.equal(employerName("Openai"), "OpenAI");
  assert.equal(employerName("Iheartmedia"), "iHeartMedia");
  assert.equal(employerName("Clear-Eyed Ai"), "Clear-Eyed AI");
  assert.equal(employerName("University Of California"), "University of California");
  assert.equal(entityName("greylock"), "Greylock");
  assert.equal(entityName("sv-angel"), "SV Angel");
});

test("research previews identify the original record, including merged feed URLs", () => {
  for (const [section, slug] of [
    ["objectives", "nvidia-oppose-gain-ai"], ["timelines", "anthropic-export-controls"],
    ["provisions", "ai-overwatch"], ["burdens", "overwatch-s6088"],
    ["nonprofits", "public-first-action"], ["money", "leading-the-future"],
    ["firms", "dentons-us-llp"], ["feed", "ev-trump-says-will-sign"],
  ] as const) {
    const meta = researchMetadata(section, slug);
    assert.equal(meta.openGraph?.url, "/" + section + "/" + slug);
    assert.match(String(meta.description), /20\d\d/);
    assert.deepEqual(meta.twitter?.images, meta.openGraph?.images);
  }
  assert.equal(researchCard("feed", "rcpt-C00916114-Greg%20Brockman")?.slug, "ev-brockman-ltf-2025");
  assert.equal(researchCard("money", "unknown"), undefined);
  assert.ok(feedItems().every(item => researchCard("feed", item.id)?.headline === item.title));
});

test("profiles and filing labels use the same reviewed company names", () => {
  const names = new Map(snapshot.companies.map((company) => [company.slug, company.name]));
  for (const [slug, name] of Object.entries(displayNames)) {
    if (names.has(slug)) assert.equal(names.get(slug), name, slug);
  }
  for (const filing of snapshot.filings) {
    assert.equal(filing.companyName, names.get(filing.companySlug), filing.uuid);
  }
});

test("compact firm labels preserve internal capitals and acronyms", () => {
  assert.equal(firmWord("ARENTFOX"), "ArentFox");
  assert.equal(firmWord("GRAYROBINSON"), "GrayRobinson");
  assert.equal(firmWord("MCGUIREWOODS"), "McGuireWoods");
  assert.equal(firmWord("MCALLISTER"), "McAllister");
  assert.equal(firmWord("FTI"), "FTI");
});

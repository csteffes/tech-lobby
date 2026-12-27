import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FirmElection, NonprofitElection } from "@/components/nonprofit-election";
import {
  electionLinksForCandidate, electionLinksForCommittee, electionMember, electionPac, electionPacs,
  electionCycle, electionRecordUrl, electionReviewed, publicFirstReceipts, publicKnowledgeReports, receiptCommittees,
} from "@/lib/nonprofit-election";
import { publicFirstTransfers, reviewedSuperPacReceipts, totalReceipts } from "@/lib/nonprofit-election-receipts";
import { fec, type SuperPacReceipt } from "@/lib/fec";
import bulk from "@/data/fec.json";

test("Dentons' amended LD-203 and its FEC entry identify one payment to Jason Smith's campaign", () => {
  const pac = electionPac("dentons-us-llp")!;
  assert.equal(pac.committeeId, "C00216127");
  assert.equal(pac.registrant, 36105);
  const found = pac.gifts.filter((gift) => gift.recipientId === "C00541862" && gift.date === "2025-12-04");
  assert.equal(found.length, 1);
  const gift = found[0];
  assert.equal(gift.amount, 2000);
  assert.equal(gift.id, "SB23.28800");
  assert.equal(gift.ld, "cb4e5b89-5e75-4b66-8869-ced9d467331f");
  assert.equal(electionMember(gift.candidateId)?.slug, "jason-smith");
  assert.ok(pac.reports.find((r) => r.id === gift.ld)?.replaces.includes("37d10c03-37f1-4750-a4c2-e6103f882927"));
  for (const links of [electionLinksForCandidate([gift.candidateId]), electionLinksForCommittee(gift.recipientId)]) {
    assert.ok(links.some(({ href }) => href === "/firms/dentons-us-llp#election"));
    assert.ok(links.every(({ href }) => !href.includes("future-of-life")));
  }
  const query = new URL(electionRecordUrl(pac.committeeId, gift.date, gift.recipient)).searchParams;
  assert.equal(query.get("committee_id"), pac.committeeId);
  assert.equal(query.get("min_date"), "12/04/2025");
  assert.equal(query.get("recipient_name"), "JASON SMITH FOR CONGRESS");
});

test("PAC records use unique transaction IDs, current LD reports, and preserve ARI campaign totals", () => {
  for (const pac of electionPacs) {
    const ids = new Set(pac.gifts.map((g) => g.file + "/" + g.id));
    assert.equal(ids.size, pac.gifts.length);
    assert.ok(pac.reports.length && pac.gifts.some((g) => g.ld));
    for (const gift of pac.gifts) {
      assert.ok(gift.date >= `${electionCycle - 1}-01-01` && gift.date <= `${electionCycle}-12-31`);
      assert.ok(gift.file && gift.image && gift.recipientId && gift.candidateId);
      if (gift.ld) assert.ok(pac.reports.some((r) => r.id === gift.ld));
    }
  }
  assert.ok(electionPac("bose-public-affairs-group")!.gifts.every((g) => g.recipient !== "SCHNEIDER FOR CONGRESS"));
  const ari = electionPac("americans-for-responsible-innovation")!;
  assert.equal(ari.committeeId, "C00893883");
  const prior = fec.companyPacGifts.filter((row) => row.committeeId === ari.committeeId);
  for (const candidate of prior) {
    const total = ari.gifts.filter((g) => g.candidateId === candidate.candidateId).reduce((sum, g) => sum + g.amount, 0);
    assert.equal(total, candidate.amount);
  }
});

test("Public First Action, Public First PAC and independent expenditures remain distinct", () => {
  assert.equal(new Set(publicFirstReceipts.map((r) => [r.recipientId, r.file, r.id].join("/"))).size, publicFirstReceipts.length);
  const totalCents = receiptCommittees.reduce((sum, r) => sum + Math.round(r.amount * 100), 0);
  assert.equal(totalCents / 100, totalReceipts(publicFirstReceipts));
  assert.ok(publicFirstReceipts.every((r) => r.donor.startsWith("PUBLIC FIRST ACTION") && !r.donorCommittee));
  if (electionReviewed === "2026-12-26") {
    assert.equal(publicFirstReceipts.length, 18);
    assert.equal(totalReceipts(publicFirstReceipts), 24334052.67);
    assert.equal(totalReceipts(publicFirstTransfers), 4349000);
    assert.equal(publicFirstReceipts.filter((r) => r.purpose.includes("IN-KIND")).length, 4);
    const publicFirst = receiptCommittees.find((row) => row.committee.committeeId === "C00930503")!;
    assert.equal(publicFirst.amount, 1000000);
    assert.equal(publicFirst.receipts[0].line, "17");
  }
  const allSpending = receiptCommittees.flatMap((row) => row.spending);
  assert.ok(allSpending.some((row) => row.side === "oppose"));
  assert.ok(allSpending.some((row) => row.side === "support"));
  assert.ok(allSpending.every((row) => fec.independentExpenditures.includes(row)));
  assert.ok(electionLinksForCommittee("C00930503").some((link) => link.href === "/nonprofits/public-first-action#election"));
});

test("merging verified receipts replaces bulk aliases and excludes intra-network transfers exactly once", () => {
  const original = bulk.superPacReceipts as SuperPacReceipt[];
  const reviewed = reviewedSuperPacReceipts(original);
  assert.deepEqual(fec.superPacReceipts, reviewed);
  const unrelated = { ...original[0], contributor: "Public First", committeeId: "C00928374", sourceUrl: "https://example.org/unverified" };
  assert.ok(reviewedSuperPacReceipts([...original, unrelated]).includes(unrelated));
  assert.equal(reviewed.filter((r) => r.contributor.startsWith("PUBLIC FIRST")).length, 0);
  assert.deepEqual(reviewedSuperPacReceipts(reviewed), reviewed);
  const nonprofit = reviewed.filter((r) => r.contributor === "Public First Action");
  const transfers = reviewed.filter((r) => r.fromEntity === "public-first-pac");
  assert.equal(nonprofit.length, new Set(publicFirstReceipts.map(r => r.recipientId)).size);
  assert.equal(nonprofit.reduce((n, r) => n + r.count, 0), publicFirstReceipts.length);
  assert.ok(nonprofit.every((r) => r.kind === "organization"));
  assert.equal(transfers.length, new Set(publicFirstTransfers.map(r => r.recipientId)).size);
  assert.ok(transfers.every((r) => r.kind === "tracked-committee"));
  assert.equal(transfers.reduce((sum, r) => sum + Math.round(100 * r.amount), 0), Math.round(totalReceipts(publicFirstTransfers) * 100));
});

test("a client profile never inherits its outside firm’s PAC payments", () => {
  const html = renderToStaticMarkup(createElement(FirmElection, { slug: "dentons-us-llp" }));
  assert.ok(html.includes("Jason Smith for Congress") && html.includes("entry 29"));
  assert.equal(html.split("SB23.28800").length - 1, 1);
  const client = renderToStaticMarkup(createElement(NonprofitElection, { slug: "future-of-life-institute" }));
  assert.ok(!client.includes("Jason Smith") && !client.includes("C00216127"));
  const ari = renderToStaticMarkup(createElement(NonprofitElection, { slug: "americans-for-responsible-innovation" }));
  assert.ok(ari.includes("C00893883") && !ari.includes("C00216127"));
});

test("Public Knowledge's no-contributions statement covers the verified half-year reports only", () => {
  const html = renderToStaticMarkup(createElement(NonprofitElection, { slug: "public-knowledge" }));
  const last = publicKnowledgeReports.at(-1)!;
  assert.ok(html.includes("No Contributions") && html.includes(`through ${last.period === "mid_year" ? "June" : "December"} ${last.year}`));
  if (electionReviewed === "2026-12-26") assert.ok(html.includes("through June 2026"));
  assert.ok(html.includes("8253262b-37b9-4e02-a8f4-299d1ad2db2d"));
  assert.ok(!html.includes("5e426b3f-78db-4fda-9212-f7226fef470b"));
});

test("Public First Action’s electioneering record identifies Budzinski without assigning a stance or a campaign payment", () => {
  const member = electionMember("H2IL13153")!;
  assert.equal(member.slug, "nikki-budzinski");
  const direct = electionLinksForCandidate(member.fec).find((link) => link.href.endsWith("#electioneering"));
  assert.equal(direct?.href, "/nonprofits/public-first-action#electioneering");
  assert.equal(electionLinksForCommittee("C30003586")[0].href, direct?.href);
  assert.ok(!electionLinksForCommittee("C00930503").some((link) => link.href === direct?.href));
  const html = renderToStaticMarkup(createElement(NonprofitElection, { slug: "public-first-action" }));
  const section = html.split('id="electioneering"')[1].split("</section>")[0];
  assert.ok(section.includes("/people/nikki-budzinski"));
  assert.ok(section.includes("without specifying support or opposition"));
  assert.ok(section.includes("BRYSON GILLETTE LLC"));
  assert.equal(html.split("$104,964.75").length - 1, 1);
  assert.ok(section.includes("Mar 5, 2026") && section.includes("Mar 9, 2026"));
  assert.ok(section.includes("1952561"));
  assert.ok(!fec.independentExpenditures.some((r) => r.committeeId === "C30003586"));
});

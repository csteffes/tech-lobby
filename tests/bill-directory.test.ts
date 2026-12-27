import assert from "node:assert/strict";
import { test } from "node:test";
import { billMatchesQuery, billSearchKey } from "../lib/bill-search";
import { billBySlug, bills, billsSponsoredBy, excludedMeasure, legislatorBySlug, migrations, seatLabel } from "../lib/congress";
import { isStandaloneBill, sponsorshipCounts } from "../lib/dashboard";
import { billClients, billClientCount, filingBillSlugs, heldBillReferences, heldFilingsForBill, quarterOf } from "../lib/filing-bills";
import { snapshot } from "../lib/snapshot";
import { billIntroductions } from "../lib/trends";
import terms from "../data/legislators.json";

test("bill titles and aliases find enacted legislation while exact citations target all types", () => {
  assert.equal(billSearchKey("H. R. 1"), "hr1");
  assert.equal(billSearchKey("S. Res. 896"), "sres896");
  const enacted = billBySlug("s146")!;
  assert.ok(billMatchesQuery(enacted, "Take it down"));
  assert.ok(billMatchesQuery(enacted, "Tools to Address Known Exploitation"));
  assert.equal(enacted.stage, "law");
  assert.ok(bills.every((bill) => bill.inclusionReason));
  for (const slug of ["hr3729", "hr3166", "hr6852", "hr7779", "hr7635", "hr4296", "hr2085", "hres1117"]) {
    assert.equal(billBySlug(slug), undefined);
    assert.ok(excludedMeasure(slug)?.url.startsWith("https://www.congress.gov/bill/119th-congress/"));
  }
});

test("disputed references remain auditable and never contribute to a client total", () => {
  const uuid = "d2c1698b-8cd0-4371-80eb-2799eefd0b4a";
  assert.ok(heldFilingsForBill("s2714").some((r) => r.filing.uuid === uuid && r.reason === "Posted before introduction"));
  assert.ok(heldFilingsForBill("s2714").some((r) => r.filing.uuid === "c3c85631-d04b-4aff-be88-b6cb9451cae1"));
  assert.ok(billClients("s2714").has("google"));
  const clients = billClients("s1367");
  assert.equal([...clients.keys()].filter((slug) => slug.includes("american-society-of-composers")).length, 1);
  assert.equal(billClientCount("s1367"), clients.size);
  for (const filing of snapshot.filings) {
    const accepted = filingBillSlugs(filing);
    for (const ref of heldBillReferences(filing)) {
      assert.ok(!accepted.includes(ref.slug));
      assert.ok(filing.documentUrl);
    }
    for (const slug of accepted) {
      const bill = billBySlug(slug);
      assert.ok(bill?.introduced && filing.posted && filing.posted.slice(0, 10) >= bill.introduced);
      assert.ok(filing.periodId >= quarterOf(bill.introduced));
    }
  }
});

test("table and trend counts agree, chamber dates and at-large districts are independent of earlier offices", () => {
  const standalone = bills.filter(isStandaloneBill);
  assert.equal(billIntroductions().reduce((n, row) => n + row.count, 0), standalone.length);
  const greg = legislatorBySlug("greg-landsman")!;
  assert.equal(billsSponsoredBy(greg.id).filter(isStandaloneBill).length, sponsorshipCounts(bills).sponsored.get(greg.id));
  assert.equal(legislatorBySlug("edward-j-markey")?.since, "2013");
  assert.equal(legislatorBySlug("james-lankford")?.since, "2015");
  const hageman = legislatorBySlug("harriet-m-hageman")!;
  const office = terms.find(p => p.id === hageman.id)?.terms.find(t => t.start === "2025-01-03");
  assert.ok(office && office.type === "rep");
  assert.match(seatLabel({ ...hageman, chamber: "House", district: office.district }), /at-large/);
  for (const bill of bills) {
    const citation = bill.type + bill.number;
    assert.equal(bill.slug, bill.congress === 119 ? citation : bill.congress + "-" + citation);
    assert.equal(billBySlug(bill.slug), bill);
  }
  const m = migrations.find((row) => row.from === "hr5388" && row.to === "hr1")!;
  assert.equal(m.toVersion, "eh");
  assert.ok(m.absentFrom.some((v) => v.code === "enr"));
  assert.equal(billBySlug("hr1")?.summaryExcerpt, true);
  assert.ok(billBySlug("hr1")?.summary.endsWith("."));
});

test("reviewed provisions are independently searchable and excluded from title trends", async () => {
  const { votesForBill, registerDocs, congresses } = await import("../lib/congress");
  assert.ok(congresses.includes(119));
  for (const slug of ["hr8994", "s6088"]) {
    const bill = billBySlug(slug)!;
    assert.equal(bill.congress, 119);
    assert.equal(bill.scope, "provision");
    assert.ok(bill.provisionUrl?.includes("BILLS-119" + slug));
    assert.equal(isStandaloneBill(bill), false);
  }
  const roll = votesForBill("s6088").find(vote => vote.key === "119-2-house-382")!;
  assert.deepEqual([roll.yes, roll.no, roll.kind], [331, 0, "passage"]);
  assert.equal(votesForBill("hr5764").find(v => v.roll === "33")?.date, "2026-01-20");
  assert.equal(registerDocs.find(d => d.id === "2026-23539")?.deadlineTime, "2027-01-19T10:00:00-05:00");
  assert.ok(registerDocs.find(d => d.id === "2025-00636")?.rins.includes("0694-AJ90"));
  for (const row of migrations) {
    const [from, to] = [row.fromDate, row.toDate];
    const expected = !from || !to ? "unknown" : from === to ? "same-day" : from < to ? "source-earlier" : "target-earlier";
    assert.equal(row.chronology, expected);
  }
});

test("a previously empty snapshot reference list cannot hide a refreshed match", () => {
  const filing = [...billClients("s1367").values()].flat()[0];
  assert.ok(filingBillSlugs({ ...filing, bills: [] }).includes("s1367"));
});

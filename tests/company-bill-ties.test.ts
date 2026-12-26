import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BillConnections } from "@/app/companies/[slug]/bill-connections";
import { billTies, tiePreview } from "@/lib/bill-ties";
import { billOnlyFirms, companyBillTies } from "@/lib/company-bill-ties";
import { bills } from "@/lib/congress";
import { billClients, billsByFilingGroup } from "@/lib/filing-bills";
import { companyBySlug, filingsForCompany, matchesScope, snapshot } from "@/lib/snapshot";

test("company pages preserve every bill-side connection, group, explanation and source exactly once", () => {
  const expected = new Map<string, string[]>();
  for (const bill of bills) {
    const ties = billTies(bill);
    const { direct, nonprofit } = tiePreview(ties);
    for (const [i, tie] of ties.entries()) {
      assert.ok(companyBySlug(tie.slug) || billOnlyFirms.has(tie.slug), tie.slug);
      const row = companyBillTies(tie.slug).find(r => r.slug === bill.slug)!;
      assert.equal(row.group, i < direct ? 0 : i < direct + nonprofit ? 1 : 2);
      assert.deepEqual(row.records, tie.records);
      expected.set(tie.slug, [...expected.get(tie.slug) ?? [], bill.slug]);
    }
  }
  const tech = snapshot.companies.filter(c => matchesScope(c.orgType, "tech-company")).map(c => c.slug);
  for (const slug of [...tech, ...billOnlyFirms.keys()]) {
    assert.deepEqual(companyBillTies(slug).map(b => b.slug).sort(), (expected.get(slug) ?? []).sort(), slug);
  }
});

test("a personal contribution cannot turn a VC into a lobbying client or a bill supporter", () => {
  const firm = "a16z-andreessen-horowitz";
  const chip = companyBillTies(firm).find(b => b.slug === "hr3447")!;
  assert.equal(chip.group, 2);
  assert.ok(chip.records.some(r => r.text.includes("Ben Horowitz")));
  assert.ok(!billClients(chip.slug).has(firm));
  assert.equal(companyBillTies("tiktok").find(b => b.slug === "hr7757")!.group, 1);
  assert.equal(companyBillTies("google").find(b => b.slug === "hr7757")!.group, 0);
  assert.ok(billOnlyFirms.has("8vc"));
  assert.ok(!billOnlyFirms.has("match-group"));
  assert.deepEqual(companyBillTies("unknown"), []);
});

test("the full list preserves validated direct filings for companies outside the tech directory", () => {
  for (const company of snapshot.companies.filter(c => c.orgType === "other")) {
    const rows = companyBillTies(company.slug);
    const filings = billsByFilingGroup(filingsForCompany(company.slug));
    for (const [slug, group] of filings) {
      const row = rows.find(b => b.slug === slug)!;
      const matches = row.records.filter(r => r.kind === "Lobbying");
      assert.equal(matches.length, 1);
      assert.deepEqual(matches[0].sources.map(s => s.url), group.map(f => f.documentUrl));
    }
  }
});

test("profile controls handle long lists, single bills and no records", () => {
  const render = (slug: string) => renderToStaticMarkup(createElement(BillConnections, { slug, rows: companyBillTies(slug) }));
  const google = render("google");
  assert.match(google, /Show all \d+ measures/);
  assert.match(google, /\d+ bills and \d+ resolutions/);
  assert.match(google, /Via a nonprofit/);
  assert.match(google, /Lawmaker only/);
  const one = render("snap");
  assert.match(one, /TAKE IT DOWN/);
  assert.doesNotMatch(one, /Expand all/);
  assert.match(render("unknown"), /no bill connections/);
});

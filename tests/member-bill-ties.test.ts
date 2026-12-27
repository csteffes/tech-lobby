import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemberBillConnections } from "@/app/people/[slug]/bill-connections";
import { billTies, tieGroup } from "@/lib/bill-ties";
import { bills, billsCosponsoredBy, billsSponsoredBy, legislatorBySlug, legislators } from "@/lib/congress";
import { memberBillTies } from "@/lib/member-bill-ties";

test("each profile includes all and only its bills, preserving every firm's original evidence once", () => {
  const eligible = bills.filter(b => b.type === "hr" || b.type === "s");
  const expected = new Map(eligible.map(bill => [bill.slug, billTies(bill).map(t => ({ ...t, group: tieGroup(t) }))]));
  for (const { id } of legislators) {
    const rows = memberBillTies(id, [...billsSponsoredBy(id), ...billsCosponsoredBy(id)]);
    const actual = rows.map(row => row.slug).sort();
    assert.deepEqual(actual, eligible.filter(b => b.sponsor === id || b.cosponsors.some(c => c.id === id)).map(b => b.slug).sort(), id);
    for (const row of rows) {
      const bill = eligible.find(b => b.slug === row.slug)!;
      assert.equal(row.sponsored, bill.sponsor === id);
      assert.equal(row.date, (row.sponsored ? bill.introduced : bill.cosponsors.find(c => c.id === id)?.date) ?? "");
      assert.equal(row.roleUrl, bill.url + (row.sponsored ? "" : "/cosponsors"));
      assert.equal(row.vehicle, bill.vehicle);
      assert.ok(row.firms.every(f => f.name));
      assert.deepEqual(row.firms.map(({ slug, group, records }) => ({ slug, group, records })), expected.get(row.slug));
    }
  }
});

test("a cosponsor can see a sponsor's PAC evidence without becoming its recipient", () => {
  const member = legislatorBySlug("frank-pallone-jr")!;
  const bill = bills.find(b => b.slug === "hr7757")!;
  const [row, ...other] = memberBillTies(member.id, [bill, bill, bills.find(b => b.slug === "hr3447")!]);
  assert.equal(other.length, 0);
  assert.equal(row.sponsored, false);
  assert.equal(row.date, "2026-06-23");
  const google = row.firms.find(f => f.slug === "google")!;
  assert.equal(google.group, 0);
  assert.ok(google.records.some(r => r.kind === "Nonprofit"));
  assert.equal(google.records.find(r => r.kind === "PAC")?.role, "Sponsor · Brett Guthrie");
  assert.equal(row.firms.find(f => f.slug === "tiktok")?.group, 1);
});

test("a VC's financial records retain the named sponsor and co-lead on a cosponsor profile", () => {
  const member = legislatorBySlug("bill-foster")!;
  const chip = memberBillTies(member.id, bills).find(b => b.slug === "hr3447")!;
  const firm = chip.firms.find(f => f.slug === "a16z-andreessen-horowitz")!;
  assert.equal(chip.sponsored, false);
  assert.equal(firm.group, 2);
  assert.ok(firm.records.some(r => r.role === "Sponsor · Bill Huizenga"));
  assert.ok(firm.records.some(r => r.role === "Co-lead · Raja Krishnamoorthi"));
});

test("119th Congress profiles distinguish larger bills, no matching evidence and no tracked bills", () => {
  const reviewed = bills.filter(b => b.congress === 119);
  function render(slug: string) {
    const { id, name } = legislatorBySlug(slug)!;
    return renderToStaticMarkup(createElement(MemberBillConnections, { member: name, rows: memberBillTies(id, reviewed) }));
  }
  assert.match(render("jodey-c-arrington"), /larger bills with AI provisions/);
  assert.match(render("tammy-baldwin"), /no documented tech or venture firm connections/);
  assert.match(render("mitch-mcconnell"), /hasn’t sponsored or cosponsored/);
});

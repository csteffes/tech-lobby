import assert from "node:assert/strict";
import { test } from "node:test";
import { GET } from "../app/api/bill-ties/route";
import { billTies, tiePreview } from "../lib/bill-ties";
import { visibleTies } from "../lib/bill-tie-preview";
import { coLeads, endorsements, interests } from "../lib/bill-tie-sources";
import { billBySlug, bills, legislatorById } from "../lib/congress";
import { billClients, heldFilingsForBill } from "../lib/filing-bills";

const ties = (slug: string) => billTies(billBySlug(slug)!);
const records = (slug: string, firm: string) => ties(slug).find(t => t.slug === firm)!.records;

test("logos are unique, limited to four and backed by cited, correctly scoped records", () => {
  for (const b of bills) {
    const clients = billClients(b.slug);
    const rows = billTies(b, clients);
    const preview = tiePreview(rows);
    const { shown, group } = visibleTies(preview, false);
    assert.equal(rows.length, new Set(preview.slugs).size);
    assert.ok(shown.length <= 4 && shown.length <= rows.length);
    const held = new Set(heldFilingsForBill(b.slug).map(r => r.filing.documentUrl));
    const overlaps = [];
    for (const row of rows) {
      const direct = row.records.some(r => ["Lobbying", "Endorsement"].includes(r.kind));
      if (direct && row.records.some(r => ["PAC", "Executive", "Employees", "Financial disclosure"].includes(r.kind)))
        overlaps.push(row.slug);
      if (shown.includes(row.slug)) {
        assert.equal(direct, group === "Bill");
      }
      for (const r of row.records) {
        assert.ok(r.sources.length && r.sources.every(s => s.label && s.url.startsWith("https://")));
        if (r.kind !== "Lobbying") continue;
        assert.deepEqual(r.sources.map(s => s.url), clients.get(row.slug)?.map(f => f.documentUrl));
        assert.ok(r.sources.every(s => !held.has(s.url)));
        assert.ok(!r.text.includes("$"));
      }
    }
    assert.deepEqual(preview.slugs.slice(0, preview.overlaps), overlaps);
    assert.deepEqual(visibleTies(preview, true).slugs.toSorted(), overlaps.toSorted());
  }
});

test("priority logos precede the four-logo cutoff without changing filters or evidence groups", () => {
  const preview = {
    slugs: ["google", "amazon", "anthropic", "amd", "openai", "nvidia", "intel"],
    overlaps: 3, direct: 6, nonprofit: 0,
  };
  assert.deepEqual(visibleTies(preview, false).shown, ["nvidia", "openai", "anthropic", "google"]);
  assert.deepEqual(visibleTies(preview, true).shown, ["anthropic", "google", "amazon"]);
  assert.deepEqual(visibleTies(preview, false, "amd").shown, ["amd"]);

  const mixed = { slugs: ["google", "amazon", "openai", "amd", "anthropic"], overlaps: 0, direct: 1, nonprofit: 2 };
  const { shown, slugs } = visibleTies(mixed, false);
  assert.deepEqual(shown, ["google"]);
  assert.deepEqual(slugs, ["google", "openai", "amazon", "anthropic", "amd"]);
  assert.equal(visibleTies(mixed, false, "openai").group, "Nonprofit");
  assert.equal(visibleTies(mixed, false, "anthropic").group, "Lawmakers");
});

test("co-leads and public records refer to actual members and exact measures", () => {
  for (const [slug, lead] of Object.entries(coLeads)) {
    const b = billBySlug(slug)!;
    for (const id of lead.ids) assert.ok(b.cosponsors.some(c => c.original && c.id === id), slug);
  }
  for (const e of endorsements) for (const slug of e.bills) assert.ok(billBySlug(slug));
  for (const i of interests) assert.ok(legislatorById(i.member));
  assert.ok(records("hr2794", "google").some(r => r.text.includes("YouTube videos")));
  assert.ok(!records("s1367", "google").some(r => r.text.includes("YouTube videos")));
  assert.ok(records("hr2385", "farsight-studios").some(r => r.text.includes("spouse")));
  assert.ok(!records("hr633", "google").some(r => r.kind === "Endorsement"));
});

test("separate employer, venture, nonprofit and outside-spending records from bill support", () => {
  const vc = records("hr3447", "a16z-andreessen-horowitz");
  assert.ok(vc.some(r => r.kind === "Executive" && r.text.includes("Ben Horowitz")));
  assert.ok(vc.some(r => r.text.includes("Marc Andreessen") && r.campaignAmount === 3500));
  assert.ok(!vc.some(r => r.kind === "Lobbying"));
  const employees = records("hr2385", "anthropic").find(r => r.kind === "Employees")!;
  assert.equal(employees.sources.filter(s => s.url.includes("/sa/11AI")).length, 2);
  assert.match(employees.text, /Five donors.*\$28,500/);
  assert.ok(records("hr7757", "google").some(r => r.kind === "Nonprofit" && r.text.includes("rewrite")));
  assert.ok(records("hr2385", "openai").some(r => r.kind === "Independent spending" && r.text.includes("personally")));
  assert.ok(records("s146", "meta-platforms").some(r => r.text.includes("after enactment")));
  assert.ok(!ties("hr9619").some(t => t.slug === "anthropic" && t.records.some(r => r.kind === "Independent spending")));
});

test("a financial tie alone cannot create a lobbying match or financial overlap", () => {
  const b = billBySlug("hr3447")!;
  const preview = tiePreview(billTies(b, new Map()));
  assert.equal(visibleTies(preview, false).group, "Lawmakers");
  assert.equal(preview.overlaps, 0);
  assert.ok(visibleTies(preview, false).shown.length > 0);
  const all = tiePreview(billTies(b));
  const vc = "a16z-andreessen-horowitz";
  assert.equal(visibleTies(all, false, vc).group, "Lawmakers");
  assert.deepEqual(visibleTies(all, false, vc).shown, [vc]);
  assert.ok(!visibleTies(all, true).slugs.includes(vc));
  const noSponsor = { ...b, sponsor: null, cosponsors: [] };
  assert.deepEqual(billTies(noSponsor, new Map()), []);
});

test("the detail endpoint returns exactly the ranked records and rejects unknown bills", async () => {
  const get = (slug: string) => GET(new Request("http://localhost/api/bill-ties?bill=" + slug));
  assert.equal(get("hr999999").status, 404);
  assert.deepEqual(await get("s1367").json(), ties("s1367"));
});

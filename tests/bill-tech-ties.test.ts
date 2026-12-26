import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BillTechTies } from "@/app/bills/[slug]/tech-ties";
import { BillTieRecord } from "@/components/bill-ties";
import { billTies, extraNames, tiePreview } from "@/lib/bill-ties";
import { billBySlug } from "@/lib/congress";
import { companyBySlug } from "@/lib/snapshot";

test("bill pages show every firm once and keep nonprofit and lawmaker ties separate", () => {
  const ties = billTies(billBySlug("hr7757")!);
  const { direct, nonprofit } = tiePreview(ties);
  const firms = ties.map(t => ({ ...t, name: companyBySlug(t.slug)?.name ?? extraNames[t.slug] }));
  const html = renderToStaticMarkup(createElement(BillTechTies, { firms, direct, nonprofit, pending: false }));
  const groups = html.split(/<h3\b/).slice(1);
  assert.equal(groups.length, 3);
  assert.match(groups[0], /Bill activity/);
  assert.match(groups[1], /Via a nonprofit/);
  assert.match(groups[2], /Lawmaker only/);
  const ids = groups.map(group => [...group.matchAll(/aria-controls="tech-tie-([^"]+)"/g)].map(match => match[1]));
  assert.deepEqual(ids.flat(), ties.map(t => t.slug));
  assert.ok(ids[0].includes("google"));
  assert.ok(ids[1].includes("tiktok"));
  assert.ok(ids[2].includes("a16z-andreessen-horowitz"));
});

test("opening a firm exposes the supporting links for each connection without another toggle", () => {
  const google = billTies(billBySlug("hr2794")!).find(t => t.slug === "google")!;
  for (const record of google.records) {
    const html = renderToStaticMarkup(createElement(BillTieRecord, { record, showAllSources: true }));
    assert.ok(html.includes(record.kind));
    assert.doesNotMatch(html, /<details/);
    const urls = [...html.matchAll(/href="([^"]+)"/g)].map(match => match[1].replaceAll("&amp;", "&"));
    assert.deepEqual(urls, record.sources.map(s => s.url));
  }
});

test("a bill without matches explains coverage and omits firm controls", () => {
  const html = renderToStaticMarkup(createElement(BillTechTies, { firms: [], direct: 0, nonprofit: 0, pending: true }));
  assert.match(html, /no documented ties/);
  assert.match(html, /latest reporting quarter/);
  assert.doesNotMatch(html, /<button|<input/);
});

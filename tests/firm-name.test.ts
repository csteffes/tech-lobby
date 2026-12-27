import assert from "node:assert/strict";
import { test } from "node:test";
import { firmDisplayName } from "../lib/firm-name";
import { firmSlug, firmsForScope, isOutsideFirmFiling, registrantLabel } from "../lib/firms";
import { getLobbyingMap } from "../lib/lobbying-map";
import { researchCard } from "../lib/research-card";
import { searchSite } from "../lib/search";
import { snapshot } from "../lib/snapshot";

test("firm names preserve brands, legal suffixes, personal names and acronyms", () => {
  for (const [raw, name] of [
    ["CUNEO GILBERT & LADUCA", "Cuneo Gilbert & LaDuca"],
    ["DININO ASSOCIATES, LLC", "DiNino Associates, LLC"],
    ["CURRENTSTRATEGIC LLC", "CurrentStrategic LLC"],
    ["IPOLICY SOLUTIONS", "iPolicy Solutions"],
    ["G2G CONSULTING", "G2G Consulting"],
    ["DLA PIPER LLP (US)", "DLA Piper LLP (US)"],
    ["HILL EAST GROUP, LLC", "HillEast Group, LLC"],
    ["THE MCKEON GROUP, INC.", "The McKeon Group, Inc."],
    ["KATHERINE OH", "Katherine Oh"],
    ["DB3, LLC (FKA THE DASCHLE GROUP)", "DB3, LLC (formerly The Daschle Group)"],
    ["CO2EFFICIENT LLC", "CO2EFFICIENT LLC"],
    ["PhrónēsisDC, LLC", "PhrónēsisDC, LLC"],
  ]) {
    assert.equal(firmDisplayName(raw), name);
    assert.equal(firmDisplayName(name), name);
  }
});

test("outside filings and network labels agree with the directory while keeping filed identities", () => {
  const firms = firmsForScope("all");
  const byName = new Map(firms.map(f => [f.registrantName, f]));
  const bySlug = new Map(firms.map(f => [f.slug, f]));
  assert.equal(bySlug.size, firms.length);
  for (const row of snapshot.filings.filter(isOutsideFirmFiling)) {
    const firm = byName.get(row.registrantName.trim())!;
    assert.equal(firm.slug, firmSlug(row.registrantName));
    assert.equal(firm.name, registrantLabel(row));
  }
  for (const firm of firms) {
    assert.doesNotMatch(firm.name, /\bFKA\b/);
    assert.equal(firm.name.split("(").length, firm.name.split(")").length, firm.name);
  }
  for (const firm of getLobbyingMap()!.firms) {
    assert.equal(firm.name, bySlug.get(firm.slug)?.name);
  }
});

test("original and corrected spellings find the same profile and preview", () => {
  for (const [filed, label, slug] of [
    ["PRASAM", "The Potomac Advocates", "prasam"],
    ["EJK, LLC", "EJK Strategies", "ejk-llc"],
    ["PACE, LLP", "PACE Government Affairs", "pace-llp"],
    ["GUIDEPOSTSTRATEGIES", "GuidePost Strategies, LLC", "guidepoststrategies-llc"],
    ["PHRONESISDC", "PhrónēsisDC, LLC", "phronesisdc-llc"],
    ["HILL EAST GROUP", "HillEast Group, LLC", "hill-east-group-llc"],
  ]) {
    for (const query of [filed, label]) {
      const hit = searchSite(query).find(g => g.type === "firm")?.hits[0];
      assert.equal(hit?.href, "/firms/" + slug);
      assert.equal(hit?.title, label);
    }
    assert.equal(researchCard("firms", slug)?.headline, label);
  }
});

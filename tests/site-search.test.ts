import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { billSearchKey } from "../lib/bill-search";
import { searchSite } from "../lib/search";

describe("site search", () => {
  it("recognizes spaced, dotted and compact congressional citations", () => {
    for (const query of ["HR 8800", "H.R. 8800", "hr8800", " HR-8800 ", "h r 8800"]) {
      assert.equal(billSearchKey(query), "hr8800");
      assert.equal(searchSite(query).find((group) => group.type === "bill")?.hits[0]?.href, "/bills/hr8800");
    }
    assert.equal(billSearchKey("S. Con. Res. 30"), "sconres30");
    assert.equal(billSearchKey("S. 500"), "s500");
    assert.equal(billSearchKey("AI Literacy and Readiness"), "ai literacy and readiness");
  });

  it("prioritizes an exact bill number over longer prefix matches", () => {
    assert.equal(searchSite("H.R. 1", 1).find((group) => group.type === "bill")?.hits[0]?.id, "hr1");
  });

  it("returns links in every search category", () => {
    for (const [query, href] of [
      ["OpenAI", "/companies/openai"],
      ["Invariant LLC", "/firms/invariant-llc"],
      ["Alma S. Adams", "/people/alma-s-adams"],
      ["AI Literacy and Readiness", "/bills/hr8747"],
      ["model licensing", "/compare?issue=licensing"],
    ]) {
      assert.ok(searchSite(query).some((group) => group.hits.some((hit) => hit.href === href)), query);
    }
    assert.deepEqual(searchSite("  "), []);
  });
});

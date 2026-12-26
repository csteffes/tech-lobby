import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { filingBillSlugs } from "../lib/filing-bills";
import { getLobbyingMap } from "../lib/lobbying-map";
import { networkEvidence } from "../lib/network-evidence";
import { snapshot } from "../lib/snapshot";

describe("LD-2 activity evidence", () => {
  it("matches every map report by exact UUID, preserving the reviewed bill and chamber scope", () => {
    const byURL = new Map(snapshot.filings.map((row) => [row.documentUrl, row]));
    const seen = new Set<string>();
    for (const period of snapshot.periods.slice(3)) {
      const map = getLobbyingMap(period.id)!;
      for (const report of map.links.flatMap((link) => link.reports)) {
        if (seen.has(report.url)) continue;
        seen.add(report.url);
        const filing = byURL.get(report.url)!;
        const activities = networkEvidence(report.url);
        assert.ok(activities?.length, report.url);
        assert.deepEqual(activities, networkEvidence(filing.uuid));
        const entities = new Set(activities.flatMap((a) => a.entities));
        assert.equal(entities.has("House"), filing.lobbiedHouse, report.url);
        assert.equal(entities.has("Senate"), filing.lobbiedSenate, report.url);
        assert.deepEqual(new Set(activities.flatMap((a) => a.billSlugs)), new Set(filingBillSlugs(filing)), report.url);
        for (const row of activities) {
          assert.ok(row.description && row.code && row.issue);
          assert.ok(row.lobbyists.every((p) => p.name && (p.id === null || Number.isInteger(p.id))));
        }
      }
    }
    assert.equal(seen.size, 2000);
    assert.equal(networkEvidence(""), null);
    assert.equal(networkEvidence("00000000-0000-0000-0000-000000000000"), null);
  });

  it("preserves recurring LDA IDs, but leaves missing IDs blank next to disclosed former positions", () => {
    for (const uuid of ["006eec38-47e5-4902-b739-894977f8dcfc", "9cc722f4-752f-4448-a7a8-39e9cd7c4b99"]) {
      const [row] = networkEvidence(uuid)!;
      assert.equal(row.issue, "Computer Industry");
      assert.ok(row.ai);
      assert.ok(row.lobbyists.some((p) => p.id === 27658 && p.name === "Bruce Mehlman"));
    }
    const [person] = networkEvidence("07b72e63-0e28-4d05-90bb-19f14baadcee")!.flatMap((a) => a.lobbyists);
    assert.equal(person.name, "Michael Clauser");
    assert.match(person.covered!, /US House of Representatives/);
    assert.equal(person.id, null);
  });

  it("does not move people or bill references between issue areas on the same report", () => {
    const activities = networkEvidence("089325fb-de16-434b-a2ad-4da63d6651fc")!;
    const tech = activities.find((a) => a.code === "TEC")!;
    const tax = activities.find((a) => a.code === "TAX")!;
    assert.equal(tech.ai, true);
    assert.equal(tax.ai, false);
    assert.ok(tech.billSlugs.includes("hr3838") && !tech.billSlugs.includes("hr1"));
    assert.deepEqual(tax.billSlugs, ["hr1"]);
    const other = networkEvidence("158f6d0c-d9ce-4b97-aa3b-22201a0cfe14")!;
    assert.ok(other.find((a) => a.code === "BUD")!.lobbyists.some((p) => p.name === "Robert Diamond"));
    assert.ok(!other.find((a) => a.code === "TAX")!.lobbyists.some((p) => p.name === "Robert Diamond"));
  });

  it("distinguishes AI text and congressional contacts on each individual activity", () => {
    const records = getLobbyingMap("2026-q3")!.links.flatMap((link) =>
      link.reports.map((report) => networkEvidence(report.url)!));
    assert.equal(records.length, 1252);
    assert.equal(records.filter((rows) => rows.some((a) => a.ai)).length, 1231);
    assert.equal(records.filter((rows) => rows.some((a) => a.ai &&
      (a.entities.includes("House") || a.entities.includes("Senate")))).length, 1222);
    const [syenta] = networkEvidence("f2fa6fcd-6d82-40a9-921f-16abd6dc423b")!;
    assert.equal(syenta.ai, false);
    assert.match(syenta.description, /Semiconductor Manufacturing/);
  });
});

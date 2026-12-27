import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { billBySlug, legislatorById } from "../lib/congress";
import { firmBySlug, firmFilters } from "../lib/firms";
import {
  nonprofitLobbyingCoverage,
  nonprofitLobbyingFor,
  nonprofitLobbyingForFirm,
  nonprofitLobbyingForMember,
} from "../lib/nonprofit-lobbying";
import { nonprofits, reportingYears } from "../lib/nonprofits";

describe("nonprofit LD-2 reports", () => {
  const reports = nonprofits.flatMap(({ slug }) => nonprofitLobbyingFor(slug));

  it("keeps the latest registrant, client and quarter exactly once", () => {
    const ids = new Set(reports.map((r) => r.uuid));
    const keys = new Set(reports.map((r) => [r.registrantId, r.clientId, r.periodId].join("/")));
    assert.equal(ids.size, reports.length);
    assert.equal(keys.size, reports.length);
    for (const r of reports) {
      assert.ok(r.superseded.every((id) => !ids.has(id)));
      assert.equal(r.documentUrl, "https://lda.gov/filings/public/filing/" + r.uuid + "/print/");
      assert.equal(r.noActivity, r.activities.length === 0);
      assert.equal(r.ai, r.activities.some((a) => a.ai));
      assert.ok(r.amount !== null || r.amountNote);
    }
    const amended = nonprofitLobbyingFor("public-knowledge").find((r) => r.periodId === "2025-q2");
    assert.equal(amended?.amended, true);
    assert.equal(amended.amount, 34535);
    assert.deepEqual(amended.superseded, ["e516a055-bdca-4268-b295-73850c1d1d78"]);
  });

  it("keeps the $13,527 Public Knowledge report intact across its three issues", () => {
    const report = nonprofitLobbyingFor("public-knowledge").find((r) => r.periodId === "2025-q4");
    assert.ok(report);
    assert.equal(report.amount, 13527);
    assert.equal(report.amountKind, "expenses");
    assert.deepEqual(report.activities.map((a) => a.ai), [true, false, false]);
    const ai = report.activities[0];
    assert.deepEqual(ai.entities, ["House"]);
    assert.deepEqual(ai.aiMemberIds.map((id) => legislatorById(id)?.last), ["McClellan", "Khanna", "Lieu"]);
    assert.ok(report.activities.every((a) => !("amount" in a)));
  });

  it("limits links to reviewed contacts and bill numbers, including on mixed issue pages", () => {
    for (const r of reports) {
      for (const a of r.activities) {
        assert.ok(a.aiMemberIds.every((id) => a.ai && a.memberIds.includes(id)));
        assert.ok(a.billSlugs.every((id) => billBySlug(id)));
        for (const id of a.memberIds) {
          assert.ok(legislatorById(id));
          assert.ok(nonprofitLobbyingForMember(id).includes(r));
        }
      }
    }
    const mixed = nonprofitLobbyingFor("public-knowledge").find((r) => r.periodId === "2025-q3")?.activities[0];
    assert.ok(mixed?.aiDescription);
    assert.match(mixed.description, /App Store Freedom Act/);
    assert.doesNotMatch(mixed.aiDescription, /App Store Freedom Act/);
    assert.ok(mixed.memberIds.includes("T000482"));
    assert.ok(!mixed.aiMemberIds.includes("T000482"));
  });

  it("uses existing profiles for firms, keeping their income distinct from expenses", () => {
    for (const r of reports) {
      if (r.amountKind === "expenses") {
        assert.equal(r.firmSlug, null);
      } else {
        assert.ok(r.firmSlug);
        assert.ok(nonprofitLobbyingForFirm(r.firmSlug).includes(r));
        const filters = firmFilters({ period: r.firmPeriod ?? undefined });
        assert.ok(firmBySlug(r.firmSlug, "all", filters));
      }
    }
    const ari = nonprofitLobbyingFor("americans-for-responsible-innovation").filter((r) => r.periodId === "2026-q3");
    assert.equal(ari.find((r) => r.amountKind === "expenses")?.amount, 610000);
    assert.equal(ari.find((r) => r.noActivity)?.amount, null);
    assert.equal(ari.find((r) => r.noActivity)?.amountNote, "Less than $5,000");
    const bg = nonprofitLobbyingForFirm("bg-advocacy-llc").find((r) => r.periodId === "2026-q2");
    assert.equal(bg?.amount, 23800);
    assert.deepEqual(bg.activities.map((a) => a.code), ["SCI", "LBR"]);
    assert.ok(bg.activities.every((a) => a.ai && a.entities.includes("Senate") && !a.memberIds.length));
    assert.equal(nonprofitLobbyingForFirm("dentons-us-llp").find((r) => r.periodId === "2026-q3")?.amount, 90000);
  });

  it("distinguishes below-threshold income, a completed search with no match and unsearched clients", () => {
    const bose = nonprofitLobbyingFor("code-org").find((r) => r.periodId === "2025-q4");
    assert.equal(bose?.terminationDate, "2025-12-01");
    assert.equal(bose.amount, null);
    assert.equal(bose.amountNote, "Less than $5,000");
    assert.ok(nonprofitLobbyingCoverage("code-org").searchUrls.some((url) => url.includes("CodeAI")));
    assert.deepEqual(nonprofitLobbyingFor("public-first-action"), []);
    assert.deepEqual(nonprofitLobbyingCoverage("public-first-action").searchedYears, reportingYears.map(Number));
    assert.deepEqual(nonprofitLobbyingCoverage("public-first-pac").searchedYears, []);
  });
});

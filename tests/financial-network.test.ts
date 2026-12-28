import assert from "node:assert/strict";
import test from "node:test";
import records from "../data/financial-network.json";
import coverage from "../data/fec-coverage.json";
import { campaignCompanies, memberCompanyTies } from "../lib/campaign-ties";
import { legislatorBySlug, legislators } from "../lib/congress";
import { correctedChecks, financialNetwork, memberSpending } from "../lib/financial-network";
import { fec } from "../lib/fec";
import { decemberChecks, decemberMembers, decemberReports } from "./fec-dates";

test("unmatched committee spending excludes held filers and does not depend on the sitting member roster", () => {
  for (const company of new Set(records.funding.map(r => r.company))) {
    const network = financialNetwork(company);
    const linked = new Set(network.paths.map(r => r.committeeId));
    for (const [id, report] of Object.entries(coverage.committees)) {
      const assigned = records.spending.filter(r => r.committeeId === id)
        .reduce((sum, r) => sum + Math.round(r.amount * 100), 0);
      const missing = linked.has(id) && report.reconciled ? Math.round(report.scheduled * 100) - assigned : 0;
      const rows = network.unmatched.filter(r => r.id === id);
      assert.equal(rows.length, missing > 0 ? 1 : 0);
      if (missing > 0) assert.equal(rows[0].amount, missing / 100);
    }
  }
  if (fec.bulkDates["webk26.zip"] === "2026-12-27") {
    assert.equal(financialNetwork("spacex").unmatched.find(r => r.id === "C00504530")?.amount, 26708663.82);
    assert.equal(financialNetwork("palantir").unmatched.find(r => r.id === "C00573733")?.amount, 3842747.47);
  }
});

test("corrected IDs recover all six PACs, without duplicating adjusted checks", () => {
  const restored = new Map<string, number>();
  for (const g of records.pacGifts.filter(r => r.candidate !== r.reported)) {
    const entity = fec.companyPacSummaries.find(p => p.committeeId === g.pac)!.entity;
    restored.set(entity, (restored.get(entity) ?? 0) + g.amount);
  }
  const keys = records.pacGifts.map(g => [g.pac, g.file, g.transactionId].join("/"));
  assert.equal(new Set(keys).size, keys.length);
  if (!decemberChecks) return;
  assert.deepEqual(Object.fromEntries(restored), {
    spacex: 10000, "dell-technologies": 5000, "meta-platforms": 2500, microsoft: 1000, amazon: 1000, oracle: 1000,
  });
  const self = legislatorBySlug("keith-self")!;
  const tie = memberCompanyTies(self.id).find(t => t.company.slug === "spacex")!;
  assert.deepEqual([tie.pac, tie.personal, tie.amount], [10000, 6600, 16600]);
  const checks = correctedChecks(self, "spacex");
  assert.deepEqual(checks.map(g => g.correction), ["H2TX03290 → H2TX00064", "H2TX03290 → H2TX00064"]);
  assert.ok(checks.every(g => g.recordsUrl?.includes("C00791293")));
});

test("parent checks begin at acquisition, founder gifts cover the cycle and employees remain separate", () => {
  const division = financialNetwork("xai");
  const parent = financialNetwork("spacex");
  assert.equal(division.parent!.since, "2026-02-02");
  const parentIds = new Set(fec.companyPacSummaries.filter(p => p.entity === "spacex").map(p => p.committeeId));
  const eligible = records.pacGifts.filter(g => parentIds.has(g.pac) && g.date && g.date >= division.parent!.since!);
  const total = (members: typeof legislators) => members.map(m => eligible.filter(g => m.fec.includes(g.candidate))
    .reduce((sum, g) => sum + g.amount, 0)).filter(v => v > 0);
  const live = total(legislators.filter(m => m.current));
  assert.deepEqual([division.parentPac.count, division.parentPac.amount], [live.length, live.reduce((a, b) => a + b, 0)]);
  if (decemberChecks) {
    const ties = decemberMembers.flatMap(m => memberCompanyTies(m.id).filter(t => t.company.slug === "spacex"));
    const direct = ties.filter(t => t.pac > 0);
    const founders = ties.flatMap(t => t.gifts.filter(g => g.donor === "Elon Musk").map(g => g.amount));
    assert.equal(division.direct.count, 0);
    assert.deepEqual([direct.length, direct.reduce((s, t) => s + t.pac, 0)], [163, 1227500]);
    const historical = total(decemberMembers);
    assert.deepEqual([historical.length, historical.reduce((a, b) => a + b, 0)], [109, 633500]);
    assert.deepEqual([ties.filter(t => t.personal > 0).length, founders.reduce((a, b) => a + b, 0)], [21, 137800]);
    assert.equal(decemberMembers.filter(m => memberCompanyTies(m.id).some(t => t.company.slug === "apple" && t.personal > 0)).length, 5);
  }
  assert.ok(division.leadership.rows.every(r => r.entries.every(e => e.name === "Elon Musk")));
  assert.deepEqual(division.support, parent.support);
  assert.deepEqual(financialNetwork("linkedin").parentPac, financialNetwork("microsoft").direct);
  assert.equal(financialNetwork("google").parentPac.amount, 0);
  assert.equal(financialNetwork("nvidia").direct.count, 0);
});

test("receipts establish connections without adding transfers or donor gifts to spending", () => {
  const musk = financialNetwork("xai");
  for (const side of ["S", "O"]) {
    const ranking = side === "S" ? musk.support : musk.oppose;
    const linked = new Set(musk.paths.map(p => p.committeeId));
    const totals = (people: typeof legislators) => people.map(m => {
      const rows = records.spending.filter(r => r.side === side && linked.has(r.committeeId) && m.fec.includes(r.candidate));
      return { slug: m.slug, rows, amount: rows.reduce((sum, r) => sum + Math.round(r.amount * 100), 0) / 100 };
    }).filter(g => g.amount > 0).sort((a, b) => b.amount - a.amount);
    const current = totals(legislators.filter(m => m.current));
    assert.equal(ranking.count, current.length);
    assert.equal(ranking.rows[0]?.amount, current[0]?.amount);
    if (decemberReports) {
      const history = totals(decemberMembers);
      assert.deepEqual([history.length, history[0].slug, history[0].amount], side === "S"
        ? [32, "susan-m-collins", 2200696.79] : [21, "sherrod-brown", 100439762.80]);
      if (side === "O") assert.deepEqual(history[0].rows.map(r => r.amount), [93335902.10, 6863590.75, 240269.95]);
    }
  }
  assert.ok(musk.paths.some(p => p.via === "SLF PAC" && p.name === "TEXAS PAC" && p.transfer));
  assert.ok(financialNetwork("openai").paths.some(p => p.via === "LEADING THE FUTURE" && p.transfer));
  assert.ok(financialNetwork("anthropic").paths.some(p => p.via === "PUBLIC FIRST" && p.transfer));
  assert.ok(!records.funding.some(p => p.committeeId === "C00694323" || p.committeeId === "C00725820"));
  assert.ok(!fec.superPacs.some(p => p.committeeId === "C00879510"));
  const shared = records.spending.find(r => r.committeeId === "C00892471" &&
    legislators.some(m => m.fec.includes(r.candidate)))!;
  const member = legislators.find(m => m.fec.includes(shared.candidate))!;
  const matches = memberSpending(member).filter(r => r.entry.committeeId === shared.committeeId && r.side === shared.side);
  assert.equal(matches.length, 1);
  assert.ok(matches[0].paths.length > 1);
  assert.equal(matches[0].entry.amount, shared.amount);
});

test("all company views keep fifth-place ties and reconcile to member records", () => {
  const current = legislators.filter(m => m.current);
  for (const { slug } of campaignCompanies) {
    const network = financialNetwork(slug);
    const existing = current.flatMap(m => memberCompanyTies(m.id).filter(t => t.company.slug === slug));
    assert.equal(network.direct.amount, existing.reduce((s, t) => s + t.pac, 0), slug);
    for (const { rows, count } of [network.direct, network.leadership, network.parentPac, network.support, network.oppose]) {
      assert.ok(rows.length >= Math.min(count, 5));
      assert.equal(new Set(rows.map(r => r.id)).size, rows.length);
      for (const row of rows) {
        assert.ok(current.some(m => m.id === row.id));
        assert.equal(row.rank, 1 + rows.filter(r => r.amount > row.amount).length);
        assert.ok(row.rank <= 5);
        assert.equal(Math.round(row.amount * 100), row.entries.reduce((s, e) => s + Math.round(e.amount * 100), 0));
        assert.ok(row.entries.every(e => new URL(e.source).hostname.endsWith(".fec.gov")));
      }
    }
  }
});

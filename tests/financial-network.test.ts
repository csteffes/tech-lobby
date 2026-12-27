import assert from "node:assert/strict";
import test from "node:test";
import records from "../data/financial-network.json";
import { campaignCompanies, memberCompanyTies } from "../lib/campaign-ties";
import { legislatorBySlug, legislators } from "../lib/congress";
import { financialNetwork, memberSpending } from "../lib/financial-network";
import { fec } from "../lib/fec";

test("corrected IDs recover all six PACs, without duplicating adjusted checks", () => {
  const restored = new Map<string, number>();
  for (const g of records.pacGifts.filter(r => r.candidate !== r.reported)) {
    const entity = fec.companyPacSummaries.find(p => p.committeeId === g.pac)!.entity;
    restored.set(entity, (restored.get(entity) ?? 0) + g.amount);
  }
  assert.deepEqual(Object.fromEntries(restored), {
    spacex: 10000, "dell-technologies": 5000, "meta-platforms": 2500, microsoft: 1000, amazon: 1000, oracle: 1000,
  });
  const self = legislatorBySlug("keith-self")!;
  const tie = memberCompanyTies(self.id).find(t => t.company.slug === "spacex")!;
  assert.deepEqual([tie.pac, tie.personal, tie.amount], [10000, 6600, 16600]);
  const checks = financialNetwork("spacex").direct.rows.find(r => r.id === self.id)!.entries;
  assert.deepEqual(checks.map(g => g.correction), ["H2TX03290 → H2TX00064", "H2TX03290 → H2TX00064"]);
  assert.ok(checks.every(g => g.recordsUrl?.includes("C00791293")));
});

test("parent checks begin at acquisition, founder gifts cover the cycle and employees remain separate", () => {
  const division = financialNetwork("xai");
  const parent = financialNetwork("spacex");
  assert.equal(division.direct.count, 0);
  assert.deepEqual([parent.direct.count, parent.direct.amount], [163, 1227500]);
  assert.equal(division.parent!.since, "2026-02-02");
  assert.deepEqual([division.parentPac.count, division.parentPac.amount], [109, 633500]);
  assert.deepEqual([division.leadership.count, division.leadership.amount], [21, 137800]);
  assert.ok(division.leadership.rows.every(r => r.entries.every(e => e.name === "Elon Musk")));
  assert.deepEqual(division.support, parent.support);
  assert.deepEqual(financialNetwork("linkedin").parentPac, financialNetwork("microsoft").direct);
  assert.equal(financialNetwork("google").parentPac.amount, 0);
  assert.equal(financialNetwork("apple").leadership.count, 5);
  assert.equal(financialNetwork("nvidia").direct.count, 0);
});

test("receipts establish connections without adding transfers or donor gifts to spending", () => {
  const musk = financialNetwork("xai");
  assert.equal(musk.support.count, 32);
  assert.equal(musk.oppose.count, 21);
  assert.equal(musk.support.rows[0].slug, "susan-m-collins");
  assert.equal(musk.support.rows[0].amount, 2200696.79);
  assert.equal(musk.oppose.rows[0].amount, 100430445.80);
  assert.ok(musk.paths.some(p => p.via === "SLF PAC" && p.name === "TEXAS PAC" && p.transfer));
  assert.ok(financialNetwork("openai").paths.some(p => p.via === "LEADING THE FUTURE" && p.transfer));
  assert.ok(financialNetwork("anthropic").paths.some(p => p.via === "PUBLIC FIRST" && p.transfer));
  assert.ok(!records.funding.some(p => p.committeeId === "C00694323" || p.committeeId === "C00725820"));
  assert.ok(!fec.superPacs.some(p => p.committeeId === "C00879510"));
  const shared = records.spending.find(r => r.committeeId === "C00892471" &&
    legislators.some(m => m.current && m.fec.includes(r.candidate)))!;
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

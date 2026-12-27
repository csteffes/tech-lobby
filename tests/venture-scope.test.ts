import assert from "node:assert/strict";
import { describe, it } from "node:test";
import registrations from "../data/lda-registrations.json";
import entities from "../data/entities.json";
import { quarterOverview } from "../lib/developments";
import { directoryFilters, directoryRows } from "../lib/directory";
import {
  companiesInScope, filingsForPeriod, matchesScope, resolveScope, snapshot, totalFor,
  type Filing, type OrgType, type ScopeId,
} from "../lib/snapshot";

const profiles = new Map(snapshot.companies.map((c) => [c.slug, c]));
const scopes: Record<ScopeId, OrgType[]> = {
  "tech-company": ["tech-company", "venture"],
  "tech-all": ["tech-company", "venture", "tech-association"],
  all: ["tech-company", "venture", "tech-association", "nonprofit", "other"],
};

describe("technology companies and venture firms", () => {
  for (const entity of entities.filter((e) => e.type === "venture")) {
    it(`classifies all registered client names for ${entity.name} together`, () => {
      assert.ok(entity.match, "Missing client-name rule");
      const pattern = new RegExp(entity.match, "i");
      const filings = snapshot.filings.filter((f) => pattern.test(f.clientName));
      if (!filings.length) {
        // A registration can describe anticipated work before any LD-2 reports it.
        const events = registrations.records.filter(r => pattern.test(r.client));
        assert.ok(events.length && events.every(r => ["RR", "RA"].includes(r.formType)));
        return;
      }
      const slugs = new Set(filings.map((f) => f.companySlug));
      assert.equal(slugs.size, 1, `Split client profiles: ${[...slugs].join(", ")}`);
      assert.equal(profiles.get(filings[0].companySlug)?.orgType, "venture");
      for (const f of filings) assert.equal(f.orgType, "venture", f.uuid);
    });
  }

  it("includes venture firms by default and keeps trade associations separate", () => {
    assert.equal(resolveScope(), "tech-company");
    assert.equal(directoryFilters({}).scope, "tech-company");
    assert.equal(matchesScope("venture", resolveScope()), true);
    assert.equal(matchesScope("tech-association", resolveScope()), false);
    const tradeGroups = entities.flatMap((e) =>
      e.type === "trade-association" && e.match ? [new RegExp(e.match, "i")] : []);
    const defaults = new Set(companiesInScope("tech-company").map((c) => c.slug));
    for (const f of snapshot.filings) {
      if (tradeGroups.some((pattern) => pattern.test(f.clientName))) {
        assert.ok(!defaults.has(f.companySlug), f.clientName);
      }
    }
    for (const scope of Object.keys(scopes) as ScopeId[]) {
      const eligible = snapshot.companies.filter((c) => scopes[scope].includes(c.orgType));
      assert.deepEqual(new Set(companiesInScope(scope).map((c) => c.slug)), new Set(eligible.map((c) => c.slug)));
    }
  });

  it("counts each source once and keeps client and filing classifications aligned", () => {
    assert.equal(profiles.size, snapshot.companies.length);
    assert.equal(new Set(snapshot.filings.map((f) => f.uuid)).size, snapshot.filings.length);
    for (const f of snapshot.filings) assert.equal(f.orgType, profiles.get(f.companySlug)?.orgType, f.uuid);
  });

  it("combines distinct outside reports but never adds them to a client's own expenses", () => {
    const lightspeed = profiles.get("lightspeed")!.byPeriod["2026-q3"];
    assert.equal(lightspeed.filingCount, 2);
    assert.equal(lightspeed.amount, 90_000 + 70_000);
    const catalyst = profiles.get("general-catalyst")!.byPeriod["2026-q1"];
    assert.equal(catalyst.filingCount, 3);
    assert.equal(catalyst.basis, "expenses");
    assert.equal(catalyst.amount, 275_000);
  });

  it("keeps nonprofit research groups and agency-only clients out of the Tech congressional ranking", () => {
    const tech = new Set(directoryRows(directoryFilters({ period: "2026-q3" })).map((r) => r.slug));
    assert.ok(tech.has("general-catalyst") && tech.has("lightspeed"));
    assert.equal(profiles.get("sequoia-capital-operations")?.orgType, "venture");
    assert.ok(!tech.has("sequoia-capital-operations"));
    for (const slug of ["palisade-research", "responsible-innovation-labs"]) {
      assert.equal(profiles.get(slug)?.orgType, "nonprofit");
      assert.ok(!tech.has(slug));
      assert.ok(directoryRows(directoryFilters({ period: "2026-q3", scope: "all" })).some((r) => r.slug === slug));
    }
  });
});

// Reconstruct eligibility from individual disclosures, independently of the
// directory's chamber flags and the snapshot's precomputed scope totals.
function quarterClients(period: string) {
  const groups = new Map<string, Filing[]>();
  for (const f of snapshot.filings) {
    if (f.periodId !== period) continue;
    const filings = groups.get(f.companySlug) ?? [];
    filings.push(f);
    groups.set(f.companySlug, filings);
  }
  return [...groups].map(([slug, filings]) => {
    const company = profiles.get(slug)!;
    const entry = company.byPeriod[period];
    const key = period + "/" + slug;
    assert.equal(entry.filingCount, filings.length, key);
    const congress = filings.filter((f) => f.lobbiedHouse || f.lobbiedSenate);
    const expenses = filings.filter((f) => f.amountKind === "expenses");
    const counted = expenses.length ? expenses : filings.filter((f) => f.amountKind === "income");
    assert.equal(entry.basis, expenses.length ? "expenses" : "income", key);
    const amount = counted.reduce((sum, f) => sum + (f.amount ?? 0), 0);
    assert.equal(entry.amount.toFixed(2), amount.toFixed(2), key);
    assert.equal(entry.countedFilings, counted.length, key);
    const reported = Boolean(counted.length || entry.countedFilings || entry.amount);
    return { slug, company, filings, congress, amount: entry.amount, reported };
  });
}

describe("quarterly scope totals and rankings", () => {
  for (const { id: period } of snapshot.periods) {
    it(`reconciles ${period} with the underlying disclosures in each scope`, () => {
      const clients = quarterClients(period);
      for (const scope of Object.keys(scopes) as ScopeId[]) {
        const eligible = clients.filter(({ company }) => scopes[scope].includes(company.orgType));
        const all = eligible.flatMap((row) => row.filings);
        const total = totalFor("ai", period, scope)!;
        assert.deepEqual(new Set(filingsForPeriod(period, scope).map((f) => f.uuid)), new Set(all.map((f) => f.uuid)), scope);
        assert.equal(total.filingCount, all.length, scope);
        assert.equal(total.clientCount, eligible.length, scope);
        assert.equal(total.amount.toFixed(2), eligible.reduce((s, c) => s + c.amount, 0).toFixed(2), scope);

        // Exclude agency-only clients. For mixed quarters count only the
        // congressional filings but keep the client's all-issue amount once.
        const active = eligible.filter((c) => c.congress.length).sort((a, b) =>
          Number(b.reported) - Number(a.reported) || b.amount - a.amount || a.company.name.localeCompare(b.company.name));
        const rows = directoryRows(directoryFilters({ period, scope }));
        assert.deepEqual(
          rows.map((r) => [r.slug, r.rank, r.amount, r.filings]),
          active.map((c, index) => [c.slug, index + 1, c.amount, c.congress.length]),
          scope,
        );
        const view = quarterOverview(period, scope);
        const amount = active.reduce((s, c) => s + c.amount, 0).toFixed(2);
        assert.equal(total.congressClientCount, active.length, scope);
        assert.equal(total.congressAmount.toFixed(2), amount, scope);
        assert.equal(view.count, active.length, scope);
        assert.equal(view.amount.toFixed(2), amount, scope);
        assert.equal(view.points.find((p) => p.id === period)?.amount, total.congressAmount, scope);
        assert.deepEqual(view.leaders, rows.slice(0, 5), scope);
      }
    });
  }
});

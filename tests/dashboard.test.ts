import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { companyDashboard } from "../lib/company-dashboard";
import { directoryFilters, directoryRows } from "../lib/directory";
import { bills, legislators } from "../lib/congress";
import { fec, networkTotals, seatLabel } from "../lib/fec";
import { snapshot } from "../lib/snapshot";
import {
  isStandaloneBill, matchesBillActivity, participation, spendingSummary, sponsorshipCounts,
} from "../lib/dashboard";

describe("directory dashboards", () => {
  it("reconciles spending and unique organizations across chambers and reporting windows", () => {
    for (const scope of ["tech-company", "tech-all", "tech-association", "all"]) {
      for (const chamber of ["house", "senate", "congress", "any"]) {
        for (const window of ["quarter", "trailing4", "all"]) {
          const filters = directoryFilters({ scope, chamber, window });
          const data = companyDashboard(filters);
          const rows = directoryRows(filters);
          const total = rows.reduce((sum, row) => sum + row.amount, 0);
          assert.equal(data.count, rows.length);
          if (rows.some((r) => r.reported)) assert.ok(data.total !== null && Math.abs(total - data.total) < .01);
          else assert.equal(data.total, null);
        }
      }
    }
  });

  it("uses the selected quarter for growth and only comparable increases for movers", () => {
    const filters = directoryFilters({});
    const data = companyDashboard(filters);
    const comparable = directoryRows({ ...filters, sort: "qoq-delta" })
      .filter((r) => Number(r.delta) > 0).slice(0, 5);
    assert.deepEqual(data.increases.map((r) => r.delta), comparable.map((r) => r.delta));
    const first = companyDashboard({ ...filters, period: snapshot.periods[0].id });
    assert.equal(first.growth, null);
    assert.deepEqual(first.increases, []);
    assert.deepEqual(companyDashboard({ ...filters, sort: "filings" }), data);
  });

  it("keeps resolutions and larger vehicles separate from standalone bill metrics", () => {
    const standalone = bills.filter(isStandaloneBill);
    assert.ok(standalone.length > 0 && standalone.length < bills.length);
    assert.ok(standalone.every((b) => !b.vehicle && !b.type.includes("res")));
    const row = { stage: "law", clientCount: 0, carriedInto: [] };
    assert.equal(matchesBillActivity(row, "passed"), true);
    assert.equal(matchesBillActivity(row, "lobbied"), false);
    assert.equal(matchesBillActivity({ ...row, stage: "reported" }, "passed"), false);
    assert.equal(matchesBillActivity({ ...row, stage: "introduced" }, "moved"), false);
    assert.equal(matchesBillActivity({ ...row, carriedInto: ["H.R. 1"] }, "carried"), true);
  });

  it("counts each participating member once per filtered roster, including cosponsors", () => {
    const { sponsored, participants } = sponsorshipCounts(bills);
    for (const chamber of ["House", "Senate"]) {
      const current = legislators.filter((p) => p.current && p.chamber === chamber);
      const summary = participation(current.map((p) => ({ participates: participants.has(p.id) })));
      assert.equal(summary.total, current.length);
      assert.equal(summary.count, current.filter((p) => bills.some((b) => isStandaloneBill(b)
        && (b.sponsor === p.id || b.cosponsors.some((c) => c.id === p.id)))).length);
      assert.ok(current.some((p) => !sponsored.has(p.id) && participants.has(p.id)));
    }
    assert.equal(participation([]).percent, "—");
    assert.equal(participation([{ participates: false }]).percent, "0%");
  });

  it("counts every itemized row, with separate support and opposition down to the cent", () => {
    const rows = fec.independentExpenditures.map((r) => ({
      ...r, name: r.candidate, seat: seatLabel(r), committeeName: r.committee,
    }));
    const summary = spendingSummary(rows);
    const totals = networkTotals();
    assert.equal(summary.total, Number(totals.itemized.toFixed(2)));
    assert.equal(summary.support, Number(totals.support.toFixed(2)));
    assert.equal(summary.oppose, Number(totals.oppose.toFixed(2)));
    assert.equal(summary.candidates.reduce((sum, r) => sum + Math.round(r.total * 100), 0), Math.round(summary.total * 100));
    const filtered = spendingSummary(rows.filter((row) => row.side === "oppose"));
    assert.equal(filtered.support, 0);
    assert.equal(filtered.total, summary.oppose);
    assert.deepEqual(spendingSummary([]).candidates, []);
    const example = spendingSummary([
      { ...rows[0], side: "support", amount: 1.01 },
      { ...rows[0], side: "oppose", amount: 2.02, committee: "second-pac" },
    ]);
    assert.equal(example.candidates.length, 1);
    assert.equal(example.candidates[0].total, 3.03);
  });
});

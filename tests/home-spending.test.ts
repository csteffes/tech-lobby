import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { quarterOverview } from "../lib/developments";
import { directoryFilters, directoryRows } from "../lib/directory";
import { homeSpending } from "../lib/home-spending";
import { profileHistory } from "../lib/company-profile";
import { billsByFilingGroup } from "../lib/filing-bills";
import { companyBySlug, snapshot } from "../lib/snapshot";

describe("Homepage spending and company trends", () => {
  it("links to the same distinct measures as the filtered company profile", () => {
    for (const scope of ["all", "tech-company"] as const) {
      for (const window of ["quarter", "trailing4"]) {
        const overview = quarterOverview("2026-q2", scope, window);
        const data = homeSpending(overview);
        for (const row of [...data.leaders, ...data.featured, ...data.decreases, ...data.increases]) {
          const company = companyBySlug(row.slug)!;
          const profile = profileHistory(company, { period: overview.period, window, chamber: "congress", scope });
          assert.equal(row.measures, billsByFilingGroup(profile.filings).size);
        }
      }
    }
  });
  it("keeps directory ranks and reports the five largest comparable dollar changes in either window", () => {
    for (const scope of ["tech-company", "all"] as const) {
      for (const [index, { id: period }] of snapshot.periods.entries()) {
        const quarter = directoryRows(directoryFilters({ scope, period }));
        const quarterly = new Map(quarter.map(row => [row.slug, row]));
        const increases = quarter.filter(row => row.delta !== null && row.delta > 0)
          .sort((a, b) => b.delta! - a.delta!).slice(0, 5);
        const decreases = quarter.filter(row => row.delta !== null && row.delta < 0)
          .sort((a, b) => a.delta! - b.delta!).slice(0, 5);

        for (const window of ["quarter", "trailing4"]) {
          const overview = quarterOverview(period, scope, window);
          const view = homeSpending(overview);
          const expected = snapshot.periods.slice(0, index + 1).slice(-8);
          assert.deepEqual(view.periods.map(p => p.id), expected.map(p => p.id));
          assert.equal(view.prior, expected.at(-2)?.id ?? null);
          assert.deepEqual(view.leaders.map(row => row.slug), overview.leaders.map(row => row.slug));
          assert.deepEqual(view.increases.map(row => row.slug), increases.map(row => row.slug));
          assert.deepEqual(view.decreases.map(row => row.slug), decreases.map(row => row.slug));

          for (const row of [...view.leaders, ...view.featured, ...view.increases, ...view.decreases]) {
            const ranked = overview.rows.find(item => item.slug === row.slug);
            const latest = quarterly.get(row.slug);
            assert.equal(row.rank, ranked?.rank ?? null);
            assert.equal(row.amount, ranked?.reported ? ranked.amount : null);
            assert.equal(row.history.length, expected.length);
            assert.equal(row.history.at(-1), latest?.reported ? latest.amount : null);
            assert.equal(row.pct, latest?.pct ?? null);
            assert.equal(row.delta, latest?.delta ?? null);
          }
        }
      }
    }
  });

  it("uses the last two quarters for NVIDIA's change even when the headline ranks four quarters", () => {
    const view = homeSpending(quarterOverview("2026-q3", "tech-company", "trailing4"));
    const [nvidia] = view.increases;
    assert.equal(nvidia.slug, "nvidia");
    assert.equal(nvidia.rank, 13);
    assert.equal(nvidia.amount, 6_150_000);
    assert.deepEqual(nvidia.history.slice(-2), [1_250_000, 2_150_000]);
    assert.equal(nvidia.delta, 900_000);
    assert.equal(nvidia.pct, 72);
    assert.deepEqual(view.featured.map(row => row.slug), ["nvidia", "openai", "anthropic"]);
  });

  it("avoids duplicate pins and leaves unreported quarters blank", () => {
    const overview = quarterOverview("2026-q1", "all");
    const nvidia = overview.rows.find(row => row.slug === "nvidia")!;
    const vertiv = overview.rows.find(row => row.slug === "vertiv")!;
    assert.equal(vertiv.reported, false);
    const view = homeSpending({ ...overview, leaders: [nvidia, vertiv] });
    assert.deepEqual(view.featured.map(row => row.slug), ["openai", "anthropic"]);
    assert.equal(view.leaders[1].amount, null);
    assert.deepEqual(view.leaders[1].history, [null, null, 140_000, 10_000, null]);
    assert.equal(view.leaders[1].delta, null);
  });

  it("restores the in-house reporting series and excludes quarters without congressional contact", () => {
    const view = homeSpending(quarterOverview("2026-q3", "all", "trailing4"));
    const roundtable = view.leaders.find(row => row.slug === "business-roundtable")!;
    assert.deepEqual(roundtable.history.slice(-2), [6_950_000, 5_810_000]);
    assert.deepEqual(roundtable.breaks, []);
    assert.equal(roundtable.pct, -1_140_000 / 6_950_000 * 100);
    assert.equal(roundtable.delta, -1_140_000);
    assert.ok(view.decreases.some(row => row.slug === roundtable.slug));

    const q2 = homeSpending(quarterOverview("2026-q2", "all"));
    const ctia = q2.decreases.find(row => row.slug === "ctia-the-wireless-association")!;
    assert.deepEqual(ctia.history, [5_340_000, null, null, null, 7_080_000, 3_640_000]);
  });
});

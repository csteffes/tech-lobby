import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { Funding } from "../components/nonprofit-funding";
import { Lobbying } from "../components/nonprofit-lobbying";
import { CompanyGifts, MemberLobbyingLinks, Supplement } from "../components/nonprofit-links";
import { SelectedFunders } from "../components/selected-funders";
import { nonprofitGifts } from "../lib/nonprofit-gifts";
import { orgHref } from "../lib/evidence";
import { firmFilters } from "../lib/firms";
import { giftDate, giftValue, nonprofitRecords } from "../lib/nonprofit-records";
import { nonprofitForEntity, nonprofitHref, nonprofits, reportYear } from "../lib/nonprofits";
import { searchSite } from "../lib/search";

describe("nonprofit profiles", () => {
  it("shows each funder once and uses its own logo, never a related employer’s", () => {
    const render = (gifts: typeof nonprofitGifts) => renderToStaticMarkup(createElement(SelectedFunders, { gifts }));
    const code = nonprofitRecords("code-org", undefined);
    const list = render(code.current);
    assert.match(list, /funder-logos\/gates-foundation.png/);
    assert.match(list, /title="Google"/);
    assert.equal(list.match(/<img /g)?.length, 5);
    assert.match(list, /\+18</);
    const grants = render(nonprofitRecords("code-org", "2025").current);
    assert.match(grants, /Gates Foundation/);
    assert.doesNotMatch(grants, /microsoft|amazon/i);
    const ari = render(nonprofitRecords("americans-for-responsible-innovation", undefined).undated);
    assert.match(ari, /omidyar-network.png/);
    assert.match(ari, /coefficient-giving.png/);
    assert.doesNotMatch(ari, /ebay|meta-platforms/);
    const people = render(nonprofitRecords("future-of-life-institute", undefined).history);
    assert.match(people, /Elon Musk/);
    assert.doesNotMatch(people, /<img|spacex/i);
    const action = render(nonprofitRecords("public-first-action", undefined).current);
    assert.equal(action.match(/<img /g)?.length, 1);
    assert.match(action, /anthropic.png/);
    assert.doesNotMatch(action, /more/);
    assert.doesNotMatch(render(nonprofitRecords("public-first-action", "2025").current), /anthropic/i);
  });

  it("finds the directory profiles without merging political committees into nonprofits", () => {
    for (const org of nonprofits) {
      const href = nonprofitHref(org.slug);
      assert.equal(nonprofitForEntity(org.alias)?.slug, org.slug);
      assert.ok(searchSite(org.name).some(({ hits }) => hits.some((hit) => hit.href === href)));
    }
    assert.notEqual(orgHref("public-first-pac"), orgHref("public-first-action"));
    assert.equal(reportYear(["2025", "2026"]), undefined);
    assert.equal(reportYear("2030"), undefined);
    assert.equal(nonprofitHref("code-org", "2025"), "/nonprofits/code-org?year=2025");
  });

  it("keeps earlier, undated and multiyear disclosures out of individual years", () => {
    const code = nonprofitRecords("code-org", "2025");
    assert.equal(code.current.find((r) => r.donor === "Gates Foundation")?.amount, 200000);
    assert.ok(code.undated.some((r) => r.periodLabel === "2025–26"));
    assert.ok(code.history.some((r) => r.periodLabel === "2024–25"));
    const fli = nonprofitRecords("future-of-life-institute", "2026");
    assert.ok(fli.history.some((r) => r.donor === "Vitalik Buterin"));
    assert.ok(fli.current.every((r) => r.date?.startsWith("2026")));
    assert.equal(nonprofitRecords("public-first-action", "2025").current.length, 0);
    assert.equal(giftDate("2025"), "2025");
    assert.equal(giftDate("2025-10"), "Oct 2025");
    assert.equal(giftDate(null), "Date undisclosed");
    for (const { slug } of nonprofits) {
      const rows = nonprofitRecords(slug, undefined);
      const records = [...rows.current, ...rows.undated, ...rows.history];
      assert.equal(records.length, nonprofitGifts.filter((r) => r.nonprofit === slug).length);
      assert.equal(new Set(records.map((r) => r.id)).size, records.length);
      for (const year of ["2025", "2026"] as const) {
        const filtered = nonprofitRecords(slug, year);
        assert.ok([...filtered.ai, ...filtered.other].every((f) => f.periodId.startsWith(year)));
        assert.ok(filtered.current.every((r) => r.date?.startsWith(year)));
      }
    }
  });

  it("uses a shared source record for the donor, recipient and lawmaker links", () => {
    const pk = nonprofitRecords("public-knowledge", "2025");
    const gift = pk.current.find((r) => r.donor === "OpenAI")!;
    assert.equal(giftValue(gift), "$100,000 or more");
    const company = renderToStaticMarkup(createElement(CompanyGifts, { slug: "openai" }));
    assert.ok(company.includes("/nonprofits/public-knowledge#gift-" + gift.id));
    const donor = renderToStaticMarkup(createElement(Funding, pk));
    assert.ok(donor.includes(gift.sources[0].url) && donor.includes('id="gift-' + gift.id + '"'));
    const reports = renderToStaticMarkup(createElement(Lobbying, pk));
    assert.equal(reports.split("$13,527").length - 1, 1);
    assert.ok(reports.includes("/people/ro-khanna"));
    const member = renderToStaticMarkup(createElement(MemberLobbyingLinks, { id: "K000389" }));
    assert.ok(member.includes("/nonprofits/public-knowledge#filing-" + pk.ai[0].uuid));
  });

  it("identifies additional LD-2s and thresholds alongside the directory snapshot", () => {
    const disclosure = (slug: string) => renderToStaticMarkup(createElement(Supplement, {
      slug, firm: true, filters: firmFilters({}),
    }));
    assert.equal(disclosure("bg-advocacy-llc"), "", "The recovered BG report must not be displayed twice");
    assert.ok(nonprofitRecords("future-of-life-institute", undefined).ai.some(r =>
      r.firmSlug === "bg-advocacy-llc" && r.amount === 23_800 && r.firmPeriod === r.periodId));
    assert.ok(disclosure("bose-public-affairs-group").includes("Less than $5,000"));
    assert.equal(disclosure("dentons-us-llp"), "");
  });
});

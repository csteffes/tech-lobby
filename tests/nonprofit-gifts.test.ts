import retired from "../data/lda-retired-profiles.json";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  employeeGivingCoverage,
  giftsForCompany,
  giftsForNonprofit,
  giftsReviewedAt,
  nonprofitGifts,
} from "../lib/nonprofit-gifts";
import { nonprofits } from "../lib/nonprofits";
import { companyBySlug } from "../lib/snapshot";

function checkDate(value: string) {
  assert.match(value, /^\d{4}(-\d{2}(-\d{2})?)?$/);
  assert.ok(new Date(value).toISOString().startsWith(value));
  assert.ok(value <= giftsReviewedAt);
}

describe("Nonprofit funding disclosures", () => {
  it("links every disclosure to a reviewed recipient, source and any related company", () => {
    assert.match(giftsReviewedAt, /^\d{4}-\d{2}-\d{2}$/);
    checkDate(giftsReviewedAt);
    assert.deepEqual(new Set(nonprofitGifts.map((g) => g.nonprofit)), new Set(nonprofits.map((n) => n.slug)));
    assert.equal(new Set(nonprofitGifts.map((g) => g.id)).size, nonprofitGifts.length);
    const disclosures = new Set<string>();
    for (const gift of nonprofitGifts) {
      assert.match(gift.id, /^[a-z0-9-]+$/);
      assert.ok(gift.donor && gift.note && gift.sources.length);
      const key = [gift.nonprofit, gift.donor, gift.date ?? gift.periodLabel, gift.sources[0].url].join("|");
      assert.ok(!disclosures.has(key), key);
      disclosures.add(key);
      if (gift.companySlug !== null) {
        assert.ok(companyBySlug(gift.companySlug) || retired.companies.some(c => c.slug === gift.companySlug), gift.companySlug);
        assert.ok(giftsForCompany(gift.companySlug).includes(gift));
      }
      assert.ok(["announced", "committed", "received", "listed", "paid"].includes(gift.status));
      assert.ok(["company", "foundation", "founder", "executive", "employees", "network", "other"].includes(gift.donorType));
      if (gift.donorType !== "company") assert.equal(gift.connection, "indirect");
      if (gift.donorType === "founder" || gift.donorType === "executive") {
        assert.ok(gift.role && gift.sources.length >= 2);
      }
      if (gift.date !== null) checkDate(gift.date);
      if (gift.periodLabel) {
        assert.equal(gift.date, null);
        assert.match(gift.periodLabel, /^\d{4}–\d{2}$/);
      }
      assert.equal(new Set(gift.sources.map((s) => s.url)).size, gift.sources.length);
    }
    for (const source of [...nonprofitGifts.flatMap((g) => g.sources), ...employeeGivingCoverage.sources]) {
      assert.equal(new URL(source.url).protocol, "https:");
      assert.ok(source.publisher && source.title);
      if (source.date) checkDate(source.date);
    }
  });

  it("keeps exact amounts, lower bounds, ranges and undisclosed values distinct", () => {
    for (const gift of nonprofitGifts) {
      const { amountKind, amount, minimum, maximum } = gift;
      assert.ok(["exact", "lower-bound", "range", "unknown"].includes(amountKind));
      assert.equal(amount !== null, amountKind === "exact");
      assert.equal(minimum !== null, amountKind === "lower-bound" || amountKind === "range");
      assert.equal(maximum !== null, amountKind === "range");
      for (const value of [amount, minimum, maximum]) {
        if (value !== null) assert.ok(Number.isFinite(value) && value > 0);
      }
      if (amountKind === "range") assert.ok(maximum > minimum);
    }
    const pk = giftsForNonprofit("public-knowledge").filter((g) => g.date === "2025");
    const openai = pk.find((g) => g.companySlug === "openai");
    assert.equal(openai?.status, "listed");
    assert.equal(openai.minimum, 100_000);
    assert.equal(openai.maximum, null);
    assert.equal(openai.amount, null);
    const amazon = pk.find((g) => g.companySlug === "amazon");
    assert.equal(amazon?.minimum, 25_000);
    assert.equal(amazon.maximum, 49_999);
  });

  it("keeps foundation commitments and personal gifts separate from corporate giving", () => {
    const microsoft = giftsForCompany("microsoft");
    const gates = microsoft.find((g) => g.donor === "Gates Foundation" && g.date === "2025-10");
    assert.equal(gates?.nonprofit, "code-org");
    assert.equal(gates.connection, "indirect");
    assert.equal(gates.status, "committed");
    assert.equal(gates.amount, 200_000);
    assert.ok(microsoft.some((g) => g.donor === "Microsoft" && g.connection === "direct"));
    const taylor = giftsForCompany("openai").find((g) => g.donor === "Bret Taylor");
    assert.equal(taylor?.connection, "indirect");
    assert.equal(taylor.periodLabel, "2025–26");
    assert.equal(taylor.date, null);
    const omidyar = giftsForCompany("ebay").find((g) => g.donor === "Omidyar Network");
    assert.equal(omidyar?.connection, "indirect");
    assert.equal(omidyar.date, null);
    assert.equal(omidyar.amountKind, "unknown");
    const vitalik = giftsForNonprofit("future-of-life-institute").find((g) => g.donor === "Vitalik Buterin");
    assert.equal(vitalik?.date, "2021");
    assert.equal(vitalik.amountKind, "unknown");
    assert.equal(vitalik.donorType, "founder");
  });

  it("records two Public First Action announcements without adding their cumulative figure", () => {
    const gifts = giftsForCompany("anthropic").filter((g) => g.nonprofit === "public-first-action" && g.date?.startsWith("2026"));
    assert.deepEqual(gifts.map((g) => g.date).sort(), ["2026-02-12", "2026-07-21"]);
    assert.ok(gifts.every((g) => g.amount === 20_000_000 && g.status === "announced"));
    assert.ok(gifts.every((g) => /election/.test(g.note)));
    assert.deepEqual(giftsForNonprofit("public-first"), []);
  });

  it("keeps program-wide employee giving outside recipient disclosures", () => {
    assert.match(employeeGivingCoverage.summary, /255\.6 million/);
    assert.match(employeeGivingCoverage.summary, /match/);
    assert.ok(employeeGivingCoverage.sources.length);
    assert.ok(nonprofitGifts.every((g) => g.amount !== 255_600_000));
    for (const gift of nonprofitGifts.filter((g) => g.donorType === "employees")) {
      assert.ok(gift.companySlug);
      assert.equal(gift.donor, companyBySlug(gift.companySlug)?.name + " employees");
    }
  });
});

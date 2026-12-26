import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TextDiff } from "@/components/ui-bits";
import { campaignCompanies, campaignRecipients, memberCompanyTies } from "@/lib/campaign-ties";
import { datedByQuarter, profileCampaignTies, profileHistory, profilePolicy } from "@/lib/company-profile";
import { billBySlug, migrations, versions } from "@/lib/congress";
import { directoryFilters, directoryRows } from "@/lib/directory";
import { companySlugForEntity, evidence, latestPolicySource, objectivesFor, orgHref } from "@/lib/evidence";
import { billClientCount, billClients, filingBillSlugs } from "@/lib/filing-bills";
import { billTextVersion, objectivePassages } from "@/lib/policy-passages";
import { companyBySlug, snapshot } from "@/lib/snapshot";

test("company profiles preserve the Congress ranking, donor amounts and fifth-place ties", () => {
  for (const entity of campaignCompanies) {
    const company = companyBySlug(companySlugForEntity(entity.slug)!)!;
    const campaign = profileCampaignTies(company)!;
    assert.equal(campaign.entity?.slug, entity.slug);
    assert.deepEqual(campaign.rows, campaignRecipients(entity.slug));
    for (const { member, selected } of campaign.rows) {
      const match = memberCompanyTies(member.id).find((tie) => tie.company.slug === entity.slug);
      assert.deepEqual(selected, match);
    }
  }
  const microsoft = profileCampaignTies(companyBySlug("microsoft")!)!;
  assert.equal(microsoft.rows.length, 6);
  assert.ok(microsoft.rows.every(({ rank, selected }) => rank === 1 && selected.amount === 17000));
  const palantir = profileCampaignTies(companyBySlug("palantir-technologies")!)!;
  assert.equal(palantir.entity?.slug, "palantir");
  assert.equal(palantir.rows[0].selected.amount, 12000);
});

test("company coverage separates partial, unmatched and untracked records from campaign rankings", () => {
  const profile = (slug: string) => profileCampaignTies(companyBySlug(slug)!);
  assert.equal(profile("openai")?.rows.length, 4);
  const nvidia = profile("nvidia")!;
  assert.equal(nvidia.entity?.slug, "nvidia");
  assert.deepEqual(nvidia.rows, []);
  const apple = profile("apple")!;
  assert.equal(apple.entity, undefined);
  assert.equal(apple.rows.length, 0);
  assert.ok(apple.disclosures.some((d) => d.member === "F000484"));
  assert.ok(profile("anthropic")?.disclosures.every((d) => d.company === "anthropic"));
  assert.equal(profile("a16z-andreessen-horowitz"), null);
});

test("earlier company views cap spending history, comparisons and filings at the requested quarter", () => {
  const company = companyBySlug("meta-platforms")!;
  const history = profileHistory(company, { period: "2025-q1" });
  assert.equal(history.amount, company.byPeriod["2025-q1"].amount);
  assert.equal(history.total, history.amount);
  assert.equal(history.amounts.length, 1);
  assert.equal(history.growth, null);
  assert.equal(history.qoq, null);
  assert.equal(history.yoy, null);
  assert.equal(history.trailing, null);
  assert.ok(history.filings.length && history.filings.every((f) => f.periodId === "2025-q1"));
  const policy = profilePolicy("anthropic", "2025-q1");
  assert.ok(policy.requests.every((r) => r.date <= "2025-03-31"));
  assert.ok(policy.positions.every((p) => p.date <= "2025-03-31"));
});

test("profile totals and matched disclosures agree with directory rows across reporting windows", () => {
  for (const window of ["quarter", "trailing4", "all"]) {
    const filters = directoryFilters({ period: "2026-q1", chamber: "house", window, scope: "all" });
    const row = directoryRows(filters).find((row) => row.slug === "meta-platforms")!;
    const history = profileHistory(companyBySlug(row.slug)!, filters);
    assert.equal(history.amount, row.amount);
    assert.equal(history.filings.length, row.filings);
    assert.ok(history.filings.every((f) => f.lobbiedHouse && f.periodId <= filters.period));
    assert.equal(history.amounts.at(-1)?.periodId, filters.period);
  }
});

test("changed accounting basis and undisclosed amounts cannot produce percentage changes", () => {
  assert.equal(profileHistory(companyBySlug("verizon")!, { period: "2025-q2" }).qoq, null);
  const history = profileHistory(companyBySlug("paradigm")!, { period: "2026-q1" });
  assert.ok(history.filings.length);
  assert.equal(history.amount, null);
  assert.equal(history.amounts.at(-1)?.amount, null);
  assert.equal(history.qoq, null);
});

test("direct requests stay distinct from a position, group membership or support for another request", () => {
  const apple = profilePolicy("apple", snapshot.latestPeriodId);
  assert.ok(apple.positions.length);
  assert.equal(apple.requests.length, 0);
  assert.equal(objectivesFor("amazon").length, 0);
  assert.ok(objectivesFor("information-technology-industry-council-iti").length);
  assert.equal(orgHref("ari"), "/companies/americans-for-responsible-innovation");
  assert.equal(orgHref("a16z"), "/companies/a16z-andreessen-horowitz");
});

test("policy text outcomes are independent of enactment and point to both dated versions", () => {
  const request = objectivesFor("anthropic").find((r) => r.id === "anthropic-sb1047-reasonable-care-clause")!;
  assert.equal(request.textOutcome, "adopted");
  assert.equal(request.stage, "vetoed");
  assert.equal(latestPolicySource(request)?.date, "2024-09-29");
  assert.equal(datedByQuarter("2026-11", "2026-q3"), false);
  assert.equal(datedByQuarter("2026-09-30", "2026-q3"), true);
  const { before, after } = objectivePassages(request);
  assert.equal(before.date, "2024-07-03");
  assert.equal(after.date, "2024-09-03");
  assert.notEqual(before.source?.url, after.source?.url);
  for (const objective of evidence.objectives) {
    for (const side of Object.values(objectivePassages(objective))) {
      if (!side.text) continue;
      assert.ok(side.source?.url && side.date, objective.id);
    }
  }
});

test("bill numbers resolve to unique clients and their actual disclosure links", () => {
  const sample = snapshot.filings.find((f) => f.amountKind === "income" && filingBillSlugs(f).length)!;
  const slug = filingBillSlugs(sample)[0];
  assert.ok(billBySlug(slug));
  const matches = snapshot.filings.filter((f) => filingBillSlugs(f).includes(slug));
  assert.equal(billClientCount(slug), new Set(matches.map((f) => f.companySlug)).size);
  assert.ok(billClients(slug).get(sample.companySlug)?.some((f) => f.documentUrl === sample.documentUrl));
  assert.equal(billClientCount("not-a-bill"), 0);
});

test("bill comparisons match official version dates by exact GovInfo package, never by introduction", () => {
  for (const item of migrations.filter((m) => !m.companion)) {
    assert.ok(billTextVersion(item.from, item.fromUrl, item.fromVersion).date);
    assert.ok(billTextVersion(item.to, item.toUrl, item.toVersion).date);
  }
  for (const [slug, steps] of Object.entries(versions)) {
    for (const step of steps) {
      const version = billTextVersion(slug, step.toUrl, step.toName);
      const packageId = step.toUrl.split("/pkg/")[1].split("/")[0];
      const record = billBySlug(slug)?.versions.find((entry) => entry.url?.includes(`/pkg/${packageId}/`));
      assert.ok(record);
      assert.equal(version.date, record.date);
      assert.equal(version.source.url, step.toUrl);
    }
  }
});

test("comparison markup keeps both quoted passages intact, including their wording and dates", () => {
  const request = objectivesFor("anthropic").find((r) => r.id === "anthropic-sb1047-reasonable-care-clause")!;
  const props = objectivePassages(request);
  const markup = renderToStaticMarkup(createElement(TextDiff, props));
  const visible = markup.replace(/<[^>]+>/g, "");
  const [original, revised] = [request.originalText!, request.finalText!].map((text) =>
    renderToStaticMarkup(createElement("p", null, text)).replace(/<[^>]+>/g, ""),
  );
  assert.ok(visible.includes(original));
  assert.ok(visible.includes(revised));
  assert.ok(visible.indexOf(original) < visible.indexOf(revised));
  assert.ok(visible.includes("2024-07-03") && visible.includes("2024-09-03"));
  assert.match(markup, /<mark/);
  assert.doesNotMatch(markup, /<del/);
});

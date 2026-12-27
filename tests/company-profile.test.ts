import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TextDiff } from "@/components/ui-bits";
import { campaignCompanies, campaignRecipients, memberCompanyTies } from "@/lib/campaign-ties";
import { datedByQuarter, profileCampaignTies, profileHistory, profilePolicy } from "@/lib/company-profile";
import { billBySlug, migrations, versions } from "@/lib/congress";
import { directoryFilters, directoryRows } from "@/lib/directory";
import { employerRecipients, employerSource, employersForMember } from "@/lib/employer-campaigns";
import { entityName, fec } from "@/lib/fec";
import { companySlugForEntity, evidence, latestPolicySource, objectivesFor, orgHref } from "@/lib/evidence";
import { billClientCount, billClients, filingBillSlugs } from "@/lib/filing-bills";
import { billTextVersion, objectivePassages } from "@/lib/policy-passages";
import { companyBySlug, snapshot } from "@/lib/snapshot";

test("company profiles preserve the Congress ranking, donor amounts and fifth-place ties", () => {
  for (const entity of campaignCompanies) {
    // SpaceXSI has a separate panel on SpaceX's profile, no own LDA profile.
    if (entity.slug === "xai") continue;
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
  assert.ok(nvidia.employerCount >= 5);
  const apple = profile("apple")!;
  assert.equal(apple.entity?.slug, "apple");
  assert.equal(apple.rows.length, 5);
  assert.ok(apple.rows.every(r => r.selected.pac === 0 && r.selected.gifts.every(g => g.donor === "Kate Adams")));
  assert.equal(profile("cohere")?.entity, undefined);
  assert.ok(apple.disclosures.some((d) => d.member === "F000484"));
  assert.ok(profile("anthropic")?.disclosures.every((d) => d.company === "anthropic"));
  assert.equal(profile("a16z-andreessen-horowitz"), null);
});

test("employer receipts match sitting members in both directions without changing their PAC rankings", () => {
  const nvidia = employerRecipients("nvidia");
  assert.equal(nvidia.count, 71);
  assert.equal(nvidia.top[0].member.slug, "alexandria-ocasio-cortez");
  assert.equal(nvidia.top[0].receipts[0].committeeId, "C00639591");
  assert.deepEqual(nvidia.top.map(r => r.amount), [19790, 19026, 18069, 15000, 13336]);
  assert.equal(employerRecipients("apple").count, 117);
  assert.deepEqual(employerRecipients("apple").top.map(r => r.amount), [50739, 43620, 26467, 23625, 17859]);
  for (const slug of new Set(fec.employerCampaigns.map(r => r.entity))) {
    const { top } = employerRecipients(slug);
    assert.equal(new Set(top.map(r => r.member.id)).size, top.length);
    for (const { member, amount, rank, receipts } of top) {
      assert.ok(member.current && rank <= 5);
      assert.equal(amount, receipts.reduce((s, r) => s + r.amount, 0));
      assert.equal(employersForMember(member.id).find(r => r.entity === slug)?.amount, amount);
      for (const receipt of receipts) {
        assert.ok(member.fec.includes(receipt.candidateId));
        assert.deepEqual(Object.keys(receipt).sort(), ["amount", "candidateId", "committeeId", "committeeName", "count", "employers", "entity", "last"]);
        const url = new URL(employerSource(receipt, receipt.employers[0]));
        assert.equal(url.searchParams.get("committee_id"), receipt.committeeId);
        assert.equal(url.searchParams.get("contributor_employer"), receipt.employers[0]);
      }
    }
  }
});

test("added PACs have their own committee IDs and sitting recipients", () => {
  for (const slug of ["amd", "intel", "cisco-systems", "qualcomm", "broadcom", "applied-materials",
    "dell-technologies", "texas-instruments", "hewlett-packard-enterprise"]) {
    const pac = fec.companyPacSummaries.find(p => p.entity === slug)!;
    assert.equal(fec.companyPacSummaries.filter(p => p.committeeId === pac.committeeId).length, 1);
    assert.ok(campaignRecipients(slug).some(r => r.selected.pac > 0));
  }
});

test("SpaceXSI keeps its historical employer labels and excludes unrelated X and SpaceX receipts", () => {
  assert.equal(entityName("xai"), "SpaceXSI");
  const { top, other } = employerRecipients("xai");
  assert.deepEqual(top, []);
  assert.deepEqual(other.map(r => [r.committeeId, r.amount, r.employers]), [
    ["C00901918", 208, ["X.AI LLC"]], ["C00941674", 1000, ["XAI"]],
  ]);
  assert.ok(campaignRecipients("spacex").every(row => row.selected.company.slug === "spacex"));
});

test("direct company profiles open on the last four quarters and retain full history on request", () => {
  const company = companyBySlug("meta-platforms")!;
  const recent = profileHistory(company, {});
  const quarters = snapshot.periods.slice(-4);
  assert.equal(recent.filters.window, "trailing4");
  assert.equal(recent.filters.chamber, "any");
  assert.equal(recent.label, `${quarters[0].label} – ${quarters.at(-1)!.label}`);
  assert.equal(recent.amount, quarters.reduce((sum, p) => sum + company.byPeriod[p.id].amount, 0));
  const full = profileHistory(company, { window: "all" });
  assert.equal(full.amount, recent.total);
  assert.deepEqual(recent.filings, full.filings.filter(f => quarters.some(p => p.id === f.periodId)));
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

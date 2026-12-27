import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TextDiff } from "@/components/ui-bits";
import { campaignCompanies, campaignRecipients, memberCompanyTies } from "@/lib/campaign-ties";
import { datedByQuarter, profileCampaignTies, profileHistory, profilePolicy } from "@/lib/company-profile";
import { billBySlug, legislators, migrations, versions } from "@/lib/congress";
import { decemberChecks, decemberMembers as reviewedRoster } from "./fec-dates";
import { directoryFilters, directoryRows } from "@/lib/directory";
import { employerRecipients, employerSource, employersForMember } from "@/lib/employer-campaigns";
import { entityName, fec } from "@/lib/fec";
import { companySlugForEntity, evidence, latestPolicySource, objectivesFor, orgHref } from "@/lib/evidence";
import { billClientCount, billClients, filingBillSlugs } from "@/lib/filing-bills";
import { billTextVersion, objectivePassages } from "@/lib/policy-passages";
import { companyBySlug, snapshot } from "@/lib/snapshot";

const sitting = legislators.filter(m => m.current);
type Member = { id: string; fec: string[] };
const campaignTotals = (roster: Member[], company: string) => roster
  .flatMap(m => memberCompanyTies(m.id).filter(tie => tie.company.slug === company).map(tie => tie.amount))
  .sort((a, b) => b - a);
const employerTotals = (roster: Member[], company: string) => {
  const receipts = fec.employerCampaigns.filter(r => r.entity === company);
  return roster.flatMap(m => {
    const entries = receipts.filter(r => m.fec.includes(r.candidateId));
    return entries.length ? [entries.reduce((n, entry) => n + Math.round(entry.amount * 100), 0) / 100] : [];
  }).sort((a, b) => b - a);
};
const topWithTies = (totals: number[]) => totals.filter(amount => amount >= (totals[4] ?? 0));

test("company profiles preserve the Congress ranking, donor amounts and fifth-place ties", () => {
  for (const entity of campaignCompanies) {
    // SpaceXSI has a separate panel on SpaceX's profile, no own LDA profile.
    if (entity.slug === "xai") continue;
    const company = companyBySlug(companySlugForEntity(entity.slug)!)!;
    const campaign = profileCampaignTies(company)!;
    assert.equal(campaign.entity?.slug, entity.slug);
    assert.deepEqual(campaign.rows, campaignRecipients(entity.slug));
    const totals = campaignTotals(sitting, entity.slug);
    assert.deepEqual(campaign.rows.map(r => r.selected.amount), topWithTies(totals));
    for (const { member, selected, rank } of campaign.rows) {
      assert.ok(member.current);
      assert.equal(rank, 1 + totals.filter(n => n > selected.amount).length);
      const match = memberCompanyTies(member.id).find((tie) => tie.company.slug === entity.slug);
      assert.deepEqual(selected, match);
    }
  }
  const palantir = profileCampaignTies(companyBySlug("palantir-technologies")!)!;
  assert.equal(palantir.entity?.slug, "palantir");
});

test("company coverage separates partial, unmatched and untracked records from campaign rankings", () => {
  const profile = (slug: string) => profileCampaignTies(companyBySlug(slug)!);
  const nvidia = profile("nvidia")!;
  assert.equal(nvidia.entity?.slug, "nvidia");
  assert.equal(nvidia.employerCount, employerTotals(sitting, "nvidia").length);
  const apple = profile("apple")!;
  assert.equal(apple.entity?.slug, "apple");
  assert.equal(profile("cohere")?.entity, undefined);
  assert.ok(apple.disclosures.some((d) => d.member === "F000484"));
  assert.ok(profile("anthropic")?.disclosures.every((d) => d.company === "anthropic"));
  assert.equal(profile("a16z-andreessen-horowitz"), null);
});

test("December 2026 campaign examples use the roster and bulk files behind the reviewed figures", { skip: !decemberChecks }, () => {
  assert.deepEqual(topWithTies(campaignTotals(reviewedRoster, "microsoft")), Array(6).fill(17000));
  assert.equal(campaignTotals(reviewedRoster, "palantir")[0], 12000);
  assert.equal(campaignTotals(reviewedRoster, "openai").length, 4);
  assert.deepEqual(campaignTotals(reviewedRoster, "nvidia"), []);
  const appleTies = reviewedRoster.flatMap(m => memberCompanyTies(m.id).filter(t => t.company.slug === "apple"));
  assert.equal(appleTies.length, 5);
  assert.ok(appleTies.every(t => t.pac === 0 && t.gifts.every(g => g.donor === "Kate Adams")));
  const nvidia = employerTotals(reviewedRoster, "nvidia");
  assert.equal(nvidia.length, 71);
  const member = reviewedRoster.find(m => m.slug === "alexandria-ocasio-cortez")!;
  assert.ok(fec.employerCampaigns.some(r => r.entity === "nvidia" && r.committeeId === "C00639591" &&
    member.fec.includes(r.candidateId) && r.amount === nvidia[0]));
  assert.deepEqual(topWithTies(nvidia), [19790, 19026, 18069, 15000, 13336]);
  const apple = employerTotals(reviewedRoster, "apple");
  assert.equal(apple.length, 117);
  assert.deepEqual(topWithTies(apple), [50739, 43620, 26467, 23625, 17859]);
  assert.deepEqual(employerTotals(reviewedRoster, "xai"), []);
  const receipts = fec.employerCampaigns.filter(r => r.entity === "xai");
  assert.deepEqual(receipts.map(r => [r.committeeId, r.amount, r.employers]), [
    ["C00901918", 208, ["X.AI LLC"]], ["C00941674", 1000, ["XAI"]],
  ]);
});

test("employer receipts match sitting members in both directions without changing their PAC rankings", () => {
  for (const slug of new Set(fec.employerCampaigns.map(r => r.entity))) {
    const { top, count, other } = employerRecipients(slug);
    const totals = employerTotals(sitting, slug);
    assert.equal(count, totals.length);
    assert.deepEqual(top.map(row => row.amount), topWithTies(totals));
    assert.deepEqual(other, fec.employerCampaigns.filter(r => r.entity === slug &&
      !sitting.some(m => m.fec.includes(r.candidateId))));
    assert.equal(new Set(top.map(r => r.member.id)).size, top.length);
    for (const { member, amount, rank, receipts } of top) {
      assert.ok(member.current && rank <= 5);
      assert.equal(rank, 1 + totals.filter(n => n > amount).length);
      assert.equal(amount, receipts.reduce((s, r) => s + Math.round(r.amount * 100), 0) / 100);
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
  const receipts = fec.employerCampaigns.filter(r => r.entity === "xai");
  assert.ok(receipts.every(r => r.employers.every(label => !/^(?:x|x corp\.?|space ?x)$/i.test(label))));
  assert.ok(campaignRecipients("spacex").every(row => row.selected.company.slug === "spacex"));
});

test("direct company profiles open on the last four quarters and retain full history on request", () => {
  const company = companyBySlug("meta-platforms")!;
  const recent = profileHistory(company, {});
  const quarters = snapshot.periods.slice(-4);
  assert.equal(recent.filters.window, "trailing4");
  assert.equal(recent.filters.chamber, "any");
  assert.equal(recent.label, `${quarters[0].label} – ${quarters.at(-1)!.label}`);
  const totals = quarters.flatMap(p => company.byPeriod[p.id]?.countedFilings ? [company.byPeriod[p.id].amount] : []);
  assert.equal(recent.amount, totals.length ? totals.reduce((sum, amount) => sum + amount, 0) : null);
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

test("changed accounting basis and below-threshold amounts cannot produce percentage changes", () => {
  assert.equal(profileHistory(companyBySlug("verizon")!, { period: "2025-q2" }).qoq, null);
  const history = profileHistory(companyBySlug("vertiv")!, { period: "2026-q1", window: "quarter" });
  assert.ok(history.filings.length);
  assert.ok(history.filings.every(f => f.amountStatus === "below-threshold" && f.amount === null));
  assert.ok((history.amounts.at(-2)?.amount ?? 0) > 0);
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

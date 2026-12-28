import assert from "node:assert/strict";
import test from "node:test";
import { comparisonState, positionDate, positionLabel, sourceType } from "@/lib/compare";
import { evidence, issues, latestPolicySource, orgHref, orgName, positionedOrgs, positionsFor, relationshipsFor } from "@/lib/evidence";
import { entityBySlug } from "@/lib/fec";
import quoteReport from "@/data/quote-report.json";

const orgs = positionedOrgs().map((org) => ({ ...org, company: false, logo: org.slug, href: null }));
const view = (query = "") => comparisonState(new URLSearchParams(query), orgs, issues, evidence.positions);

test("discovery leads with distinct questions and collapses sparse evidence", () => {
  const state = view();
  assert.deepEqual(state.visible.slice(0, 3).map((r) => [r.id, r.kind]), [
    ["gain-ai-act", "Direct disagreement"],
    ["independent-audits", "Different approaches"],
    ["privacy", "Common ground"],
  ]);
  assert.equal(state.open, "gain-ai-act");
  assert.ok(state.sparseCount > 0);
  assert.ok(state.visible.every((row) => row.cells.length >= 2));
  const all = view("sparse=1");
  assert.equal(all.visible.length, state.visible.length + state.sparseCount);
  assert.ok(all.visible.some((row) => !row.cells.length));
});

test("the GAIN AI disagreement survives the later H200 statement and the old issue deep link", () => {
  const query = "orgs=microsoft,nvidia&issue=export-controls";
  const state = view(query);
  const gain = state.visible.find((row) => row.id === "gain-ai-act")!;
  assert.deepEqual(gain.cells.map((c) => [c.org.slug, c.position.stance, sourceType(c.position)]), [
    ["microsoft", "support", "Reporting"],
    ["nvidia", "oppose", "Quoted statement in reporting"],
  ]);
  assert.equal(gain.cells[1].history[0].date, "2025-09-04");
  assert.equal(state.visible.find((row) => row.id === "h200-licenses")?.cells[0].position.date, "2026-01-14");
  assert.deepEqual(view(query + "&filter=direct").visible.map((row) => row.id), ["gain-ai-act"]);
  assert.deepEqual(view(query + "&filter=differences").visible.map((row) => row.id), ["gain-ai-act", "ai-diffusion-rule"]);
  assert.deepEqual(view("orgs=microsoft,amazon&filter=direct").visible, []);
  const diffusion = view("filter=direct").visible.find((r) => r.id === "ai-diffusion-rule")!;
  assert.deepEqual(diffusion.cells.slice(0, 2).map((cell) => cell.org.slug), ["anthropic", "nvidia"]);
  assert.match(diffusion.cells[1].history[0].sources[0].url, /blogs\.nvidia\.com/);
});

test("same question does not imply same proposal and quotes link to the checked originals", () => {
  const query = "orgs=google,openai,ibm&issue=evaluation-auditing";
  const row = view(query).visible.find((item) => item.id === "independent-audits")!;
  assert.equal(row.kind, "Different approaches");
  assert.deepEqual(row.cells.map(({ position }) => positionLabel(position)), ["Voluntary first", "Mandatory", "Opposed"]);
  assert.equal(view(query + "&filter=direct").visible.length, 0);
  const [google, openai] = row.cells;
  assert.match(google.position.sources[0].url, /#page=11$/);
  assert.match(openai.position.sources[0].url, /#page=5$/);
  assert.doesNotMatch(openai.position.quote!, /Street|94158/);
  const checked = quoteReport.quotes as Record<string, { url: string | null; status: string }>;
  for (const cell of [google, openai]) {
    const report = checked[cell.position.quote!];
    assert.equal(report.status, "found");
    assert.equal(report.url, cell.position.sources[0].url);
  }
  const exports = evidence.positions.find((p) => p.entity === "google" && p.issue === "export-controls")!;
  assert.equal(exports.confidence, "verified");
  assert.match(exports.sources[0].url, /files\.nitrd\.gov/);
  assert.equal(checked[exports.quote!].url, exports.sources[0].url);
  assert.ok(!evidence.positions.some((p) => p.entity === "microsoft" && p.issue === "kids-safety"));
  assert.ok(!evidence.latestPositions.some((p) => /this session|was not retrieved|fetched page/.test(p.summary)));
});

test("shared table links restore filters, expanded quotes, selection order and explicit empty states", () => {
  const query = "view=table&orgs=google,openai,google,unknown&issues=privacy,evaluation-auditing&filter=differences&open=independent-audits&details=1";
  const state = view(query);
  assert.ok(state.table && state.details);
  assert.equal(state.open, "independent-audits");
  assert.deepEqual(state.selected.map((o) => o.slug), ["google", "openai"]);
  assert.deepEqual(state.topics.map((t) => t.slug), ["privacy", "evaluation-auditing"]);
  assert.equal(state.filter, "differences");
  assert.equal(view("open=none").open, null);
  assert.deepEqual(view("orgs=").selected, []);
  assert.deepEqual(view("issue=unknown").visible, []);
  assert.equal(positionDate("2025-03"), "Mar 2025");
  assert.equal(positionDate("2026"), "2026");
  assert.equal(positionDate("2025-09-06"), "Sep 6, 2025");
  const openWeights = evidence.positions.filter((p) => p.sources[0].title === "Open Weights and American AI Leadership");
  assert.ok(openWeights.length > 1 && openWeights.every((p) => sourceType(p) === "Signed letter"));
});

test("generated proposal histories match the client and search counts for every organization", () => {
  const all = view("sparse=1&orgs=" + orgs.map((o) => o.slug).join(","));
  const published = new Set(evidence.latestPositions.map((p) => JSON.stringify(p)));
  assert.equal(new Set(all.visible.map((r) => r.id)).size, all.visible.length);
  for (const row of all.visible) {
    assert.ok(row.question.endsWith("?"), row.id);
    for (const { position } of row.cells) {
      assert.ok(published.delete(JSON.stringify(position)), position.entity + " " + row.id);
      assert.notEqual(position.stance, "no-position");
    }
  }
  assert.equal(published.size, 0);
  for (const org of orgs) {
    assert.equal(org.count, all.visible.filter((row) => row.cells.some((cell) => cell.org.slug === org.slug)).length, org.slug);
  }
  const names = orgs.filter((o) => o.slug.startsWith("cais")).map((o) => o.name);
  assert.equal(names.length, new Set(names).size);
});

test("the CAIS research nonprofit, Action Fund profile and FEC committee retain distinct identities", () => {
  const fund = "center-for-ai-safety-action-fund";
  assert.equal(orgName("cais"), "Center for AI Safety");
  assert.equal(orgName("cais-action-fund"), "Center for AI Safety Action Fund");
  assert.equal(orgHref("cais-action-fund"), "/companies/" + fund);
  assert.notEqual(orgHref("cais"), orgHref("cais-action-fund"));
  assert.ok(positionsFor("cais").length);
  assert.ok(positionsFor(fund).every(row => row.entity !== "cais"));
  assert.ok(relationshipsFor(fund).some(row => row.from === "cais-action-fund" && row.to === "cais"));
  assert.equal(entityBySlug("cais")?.name, "Center for AI Safety Action Fund");
  assert.ok(entityBySlug("cais")?.fec.includes("C00905257"));
});

test("GAIN AI was left out of the enacted defense bill", () => {
  for (const id of ["nvidia-oppose-gain-ai", "microsoft-amazon-support-gain-ai"]) {
    const request = evidence.objectives.find((o) => o.id === id)!;
    assert.equal(request.textSubject, "GAIN AI provision");
    assert.equal(request.textOutcome, "rejected");
    assert.equal(request.stageSubject, "FY2026 defense bill");
    assert.equal(request.stage, "law");
    assert.match(request.outcomeSummary, /without the GAIN AI provision/);
    assert.match(latestPolicySource(request)?.url ?? "", /PLAW-119publ60/);
  }
});

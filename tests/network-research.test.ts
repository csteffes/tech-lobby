import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gzipSync } from "node:zlib";
import { filingBillSlugs } from "../lib/filing-bills";
import { getLobbyingMap } from "../lib/lobbying-map";
import { networkEvidence } from "../lib/network-evidence";
import { getNetworkResearch } from "../lib/network-research";
import { coveredRole, nameOnly, selectNetworkResearch } from "../lib/network-research-view";
import { snapshot } from "../lib/snapshot";

const data = getLobbyingMap("2026-q3")!;
const research = getNetworkResearch(data);
const select = (companies: string[], quarter = -1, firm?: string) =>
  selectNetworkResearch({ data, research, companies, quarter, firm });
const example = ["amd", "scale-ai"];
const mehlman = "mehlman-consulting-inc";
const cornerstone = "cornerstone-government-affairs-inc";

describe("network research", () => {
  it("matches a shared lobbyist only at the same firm in quarters when both clients filed", () => {
    const pair = select(example);
    assert.equal(pair.reports.length, 14);
    assert.equal(pair.reviewed, pair.reports.length);
    const bruce = pair.people.find((match) => research.people[match.index].name === "Bruce Mehlman")!;
    assert.ok(bruce);
    assert.equal(research.people[bruce.index].id, 27658);
    assert.equal(nameOnly(bruce), false);
    assert.equal(bruce.refs.length, 8);
    assert.ok(bruce.refs.every((ref) => ref.firm === mehlman));
    assert.ok(pair.issues.some((match) => research.issues[match.index] === "Computer Industry"));
    assert.equal(pair.bills.length, 0);
    for (const match of [...pair.people, ...pair.issues, ...pair.bills]) {
      for (const a of match.refs) {
        assert.ok(match.refs.some((b) => a.company !== b.company && a.firm === b.firm &&
          a.report.quarter === b.report.quarter));
      }
    }
    const latest = select(example, 3);
    assert.equal(latest.reports.length, 2);
    assert.ok(latest.reports.every((ref) => ref.firm === mehlman && ref.report.quarter === 3));
    assert.equal(select(example, 3, cornerstone).reports.length, 0);
    assert.equal(select(["amd"], 3, cornerstone).reports.length, 1);
  });

  it("scopes both the reports and the people to the selected firm and clients", () => {
    const first = select(example, -1, mehlman);
    const second = select(example, -1, cornerstone);
    assert.equal(first.reports.length, 8);
    assert.equal(second.reports.length, 6);
    assert.ok(first.people.length && second.people.length);
    for (const [view, firm] of [[first, mehlman], [second, cornerstone]] as const) {
      assert.ok(view.reports.every((r) => r.firm === firm && example.includes(r.company)));
      assert.deepEqual(new Set(view.context.map((c) => c.slug)), new Set(example));
      for (const person of view.people) {
        assert.ok(person.refs.every((r) => r.firm === firm));
        assert.deepEqual(new Set(person.refs.map((r) => r.company)), new Set(example));
      }
    }
  });

  it("links to exact source documents and excludes unverified bill references", () => {
    const docs = new Map(snapshot.filings.map((f) => [f.documentUrl, f]));
    const pair = select(["microsoft", "nvidia"]);
    assert.ok(pair.bills.some((match) => research.bills[match.index].slug === "s4784"));
    for (const b of pair.bills) {
      for (const ref of b.refs) {
        const filing = docs.get(ref.report.url)!;
        assert.equal(filing.companySlug, ref.company);
        assert.equal(filing.periodId, data.periods[ref.report.quarter].id);
        assert.ok(filingBillSlugs(filing).includes(research.bills[b.index].slug));
      }
    }
  });

  it("uses only AI entries naming the House or Senate for person and issue matches", () => {
    for (const [i, link] of data.links.entries()) {
      for (const [j, report] of link.reports.entries()) {
        const relevant = networkEvidence(report.url)?.filter((a) =>
          a.ai && a.entities.some((e) => e === "House" || e === "Senate"));
        const [people, issues] = research.reports[i][j];
        assert.equal(people === null, !relevant);
        assert.deepEqual(new Set(issues.map((index) => research.issues[index])),
          new Set(relevant?.map((a) => a.issue)));
        const roster = relevant?.flatMap((row) => row.lobbyists) ?? [];
        for (const index of people ?? []) {
          const person = research.people[index];
          assert.ok(roster.some((p) => (p.id !== null && p.id === person.id) ||
            p.name.toLowerCase() === person.name.toLowerCase()), report.url);
        }
      }
    }
  });

  it("keeps dates, name-only evidence, registered roles and cycle-level money distinct", () => {
    const result = select([], 3, mehlman);
    assert.ok(result.people.every((p) => p.refs.every((r) => r.firm === mehlman)));
    for (const p of result.people) {
      assert.equal(nameOnly(p), p.refs.some((r) => r.row[4].includes(p.index)));
      for (const ref of p.refs) {
        const position = coveredRole(research, ref, p.index);
        if (position) assert.ok(networkEvidence(ref.report.url)?.some((activity) =>
          activity.lobbyists.some((person) => person.covered === position)));
      }
    }
    const context = select(example, 0).context;
    assert.equal(context.find((c) => c.slug === "amd")?.position?.label, "Chip export controls");
    assert.ok(context.find((c) => c.slug === "scale-ai")?.moves.some((m) => m.label === "Michael Kratsios"));
    assert.ok(context.every((c) => c.moves.every((m) => m.from === 0)));
    assert.ok(context.every((c) => c.employees && c.employees.amount > 0));
    assert.equal(research.cycle, 2026);
  });

  it("does not repeat the graph or filing URLs in the client index", () => {
    const payload = JSON.stringify(research);
    assert.ok(!payload.includes(data.links[0].reports[0].url));
    assert.ok(gzipSync(payload).byteLength < 90_000);
  });
});

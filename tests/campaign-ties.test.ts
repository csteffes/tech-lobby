import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { campaignCompanies, campaignRecipients, campaignTiePreview, memberCompanyTies } from "../lib/campaign-ties";
import { legislatorBySlug, legislators } from "../lib/congress";
import { entityName, executiveGiftGroups, fec } from "../lib/fec";
import { companyBillTies } from "../lib/company-bill-ties";
import { decemberChecks, decemberMembers } from "./fec-dates";
import { compareCompanyPriority, priorityCompanySlugs } from "../lib/company-priority";

describe("campaign ties on the Congress page", () => {
  it("attributes each personal donation to its reported employer, separately from founder history", () => {
    const receipt = { ...fec.executiveGifts[0], person: "joe-lonsdale" };
    const groups = executiveGiftGroups({ executiveGifts: [
      { ...receipt, amount: 100, reportedEmployer: "8VC" },
      { ...receipt, amount: 200, reportedEmployer: "EIGHT VC LLC" },
      { ...receipt, amount: 300, reportedEmployer: "PALANTIR TECHNOLOGIES INC." },
      { ...receipt, amount: 400, reportedEmployer: "Investor" },
      { ...receipt, amount: 500, reportedEmployer: "8VC / Palantir" },
    ] });
    assert.deepEqual(groups.map(row => [row.org, row.gifts.map(g => g.amount)]),
      [["8vc", [100, 200]], ["palantir", [300]]]);
    assert.equal(entityName(groups[0].org), "8VC");
    assert.match(groups[0].note ?? "", /Palantir co-founder/);
  });

  it("keeps 8VC gifts out of Palantir profiles, bills and member rankings", () => {
    const sources = new Set(fec.executiveGifts.filter(g =>
      g.person === "joe-lonsdale" && g.reportedEmployer === "8VC").map(g => g.sourceUrl));
    const groups = executiveGiftGroups();
    assert.equal(groups.flatMap(group => group.gifts).length, fec.executiveGifts.length);
    if (decemberChecks) {
      assert.ok(sources.size > 0);
      assert.ok(companyBillTies("8vc").some(b => b.records.some(r => r.text.includes("Joe Lonsdale"))));
    }
    for (const group of groups.filter(g => g.org === "palantir")) {
      assert.ok(group.gifts.every(g => !sources.has(g.sourceUrl)));
    }
    for (const bill of companyBillTies("palantir-technologies")) {
      assert.ok(bill.records.filter(r => r.kind === "Executive").every(r => r.sources.every(s => !sources.has(s.url))));
    }
    for (const member of legislators) {
      const palantir = memberCompanyTies(member.id).find(tie => tie.company.slug === "palantir");
      assert.ok(!palantir?.gifts.some(gift => sources.has(gift.source)));
    }
  });

  it("ranks sitting members once, preserves ties at fifth and reconciles each campaign total", () => {
    for (const { slug } of campaignCompanies) {
      const rows = campaignRecipients(slug);
      const amounts = legislators.filter(m => m.current).flatMap(m => memberCompanyTies(m.id)
        .filter(tie => tie.company.slug === slug).map(tie => tie.amount)).sort((a, b) => b - a);
      assert.deepEqual(rows.map(r => r.selected.amount), amounts.filter(value => value >= (amounts[4] ?? 0)));
      assert.equal(new Set(rows.map((r) => r.member.id)).size, rows.length);
      rows.forEach(({ member, rank, selected, others }, index) => {
        assert.ok(member.current);
        assert.equal(selected.company.slug, slug);
        assert.equal(rank, 1 + rows.filter((r) => r.selected.amount > selected.amount).length);
        assert.ok(rank <= 5);
        if (index) assert.ok(rows[index - 1].selected.amount >= selected.amount);
        if (index >= 5) assert.equal(selected.amount, rows[4].selected.amount);
        assert.ok(others.every((t, i) => t.company.slug !== slug && (!i || t.amount <= others[i - 1].amount)));
        for (const tie of [selected, ...others]) {
          const cents = tie.gifts.reduce((sum, g) => sum + Math.round(g.amount * 100), 0);
          assert.equal(cents, Math.round(tie.amount * 100));
          assert.ok(tie.gifts.every((g) => new URL(g.source).hostname.endsWith(".fec.gov")));
        }
      });
    }
  });

  it("keeps executive giving and PAC gifts identifiable and excludes party gifts", () => {
    const rows = campaignRecipients("microsoft");
    assert.ok(rows.every((r) => r.selected.gifts.every((g) => !g.detail.includes("NRSC"))));
    if (decemberChecks) {
      const collins = memberCompanyTies(legislatorBySlug("susan-m-collins")!.id).find(t => t.company.slug === "microsoft")!;
      assert.equal(collins.amount, 17000);
      assert.equal(collins.gifts.filter((g) => g.kind === "PAC").length, 1);
      assert.deepEqual(collins.gifts.filter((g) => g.kind === "Personal").map((g) => g.amount), [3500, 3500]);
    }
  });

  it("excludes independent spending from campaign gifts across roster changes", () => {
    for (const row of campaignRecipients("openai")) {
      assert.ok(row.selected.gifts.every(g => ["PAC", "Personal"].includes(g.kind)));
      assert.ok(row.selected.gifts.every(g => !g.source.includes("independent-expenditures")));
    }
    if (decemberChecks) {
      const rows = decemberMembers.flatMap(member => memberCompanyTies(member.id)
        .filter(t => t.company.slug === "openai").map(selected => ({ member, selected })));
      assert.equal(rows.length, 4);
      const rounds = rows.find((r) => r.member.last === "Rounds")!;
      assert.ok(fec.independentExpenditures.some((r) => r.candidateId && rounds.member.fec.includes(r.candidateId)));
      for (const { selected } of rows) {
        assert.equal(selected.amount, 3500);
        assert.deepEqual(selected.gifts.map((g) => g.donor), ["Sam Altman"]);
      }
      assert.ok(decemberMembers.every(m => !memberCompanyTies(m.id).some(t => t.company.slug === "nvidia")));
    }
    assert.deepEqual(campaignRecipients("unknown"), []);
  });
});

describe("tech company ties on member profiles", () => {
  const tiesFor = (slug: string) => memberCompanyTies(legislatorBySlug(slug)!.id);

  it("pins matched companies without displacing the five largest totals or changing ranks", () => {
    const ties = tiesFor("brett-guthrie");
    const original = structuredClone(ties);
    const { visible, rest } = campaignTiePreview(ties, 5);
    const pins = ties.filter(t => priorityCompanySlugs.includes(t.company.slug))
      .sort((a, b) => compareCompanyPriority(a.company.slug, b.company.slug));
    if (decemberChecks) assert.deepEqual(visible.slice(0, 2).map(t => [t.company.slug, t.rank, t.amount]), [
      ["openai", 9, 3500], ["anthropic", 9, 3500],
    ]);
    assert.deepEqual(visible.slice(0, pins.length), pins);
    assert.deepEqual(visible.slice(pins.length), ties.slice(0, 5).filter(t => !pins.includes(t)));
    assert.deepEqual(rest, ties.slice(5).filter(t => !pins.includes(t)));
    assert.deepEqual(ties, original);
    assert.deepEqual(campaignTiePreview(ties).visible, [...visible, ...rest]);
    assert.deepEqual(campaignTiePreview([]), { visible: [], rest: [], hasPins: false });
  });

  it("uses the same three-company priority when NVIDIA has a matching record", () => {
    const sample = tiesFor("brett-guthrie").slice(0, 4);
    const firms = ["google", "anthropic", "nvidia", "openai"];
    const ties = sample.map((tie, i) => ({ ...tie, company: campaignCompanies.find(c => c.slug === firms[i])! }));
    assert.deepEqual(campaignTiePreview(ties).visible.map(t => t.company.slug), ["nvidia", "openai", "anthropic", "google"]);
  });

  it("reconciles ranked company totals to the source records on every profile", () => {
    for (const member of legislators) {
      const ties = memberCompanyTies(member.id);
      assert.equal(new Set(ties.map((tie) => tie.company.slug)).size, ties.length);
      ties.forEach((tie, i) => {
        assert.ok(tie.company.type === "company" && tie.amount > 0);
        assert.equal(tie.rank, 1 + ties.filter((other) => other.amount > tie.amount).length);
        assert.equal(tie.tied, ties.some((other) => other !== tie && other.amount === tie.amount));
        if (i) assert.ok(ties[i - 1].amount >= tie.amount);
        const pac = fec.companyPacGifts.filter((g) => member.fec.includes(g.candidateId) && g.entity === tie.company.slug)
          .reduce((sum, g) => sum + Math.round(g.amount * 100), 0);
        assert.equal(tie.pac, pac / 100);
        assert.equal(Math.round((tie.pac + tie.personal) * 100), Math.round(tie.amount * 100));
      });
    }
  });

  it("uses the full recipient list, includes adjustments and keeps tied companies accessible", () => {
    for (const member of legislators) {
      for (const tie of memberCompanyTies(member.id)) {
        assert.equal(Math.round(100 * tie.personal), tie.gifts.filter(g => g.kind === "Personal")
          .reduce((sum, gift) => sum + Math.round(100 * gift.amount), 0));
      }
    }
    if (!decemberChecks) return;
    const lujan = tiesFor("ben-ray-lujan");
    assert.deepEqual(lujan.map((tie) => tie.rank), [1, 2, 2, 4, 5, 5]);
    assert.deepEqual(lujan.slice(4).map((tie) => tie.company.slug), ["cisco-systems", "dell-technologies"]);
    const microsoft = tiesFor("dan-sullivan").find((tie) => tie.company.slug === "microsoft")!;
    assert.deepEqual([microsoft.pac, microsoft.personal, microsoft.amount], [10000, 400, 10400]);
    assert.ok(microsoft.gifts.some((gift) => gift.amount === -6600));
    const google = tiesFor("kevin-hern").find((tie) => tie.company.slug === "google")!;
    assert.equal(google.pac, 3000);
    assert.equal(google.gifts.length, 2);
  });

  it("keeps profiles and the company directory consistent while limiting directory ranks to sitting members", () => {
    for (const { slug } of campaignCompanies) {
      for (const row of campaignRecipients(slug)) {
        assert.ok(row.member.current);
        const ties = memberCompanyTies(row.member.id);
        assert.deepEqual(row.selected, ties.find((t) => t.company.slug === slug));
        assert.deepEqual(row.others, ties.filter((t) => t.company.slug !== slug));
      }
    }
    if (!decemberChecks) return;
    assert.ok(tiesFor("markwayne-mullin").length > 0);
    assert.equal(tiesFor("maria-cantwell").length, 1);
    assert.deepEqual(tiesFor("amy-klobuchar"), []);
    assert.deepEqual(tiesFor("darline-graham"), []);
  });
});

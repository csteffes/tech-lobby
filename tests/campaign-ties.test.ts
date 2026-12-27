import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { campaignCompanies, campaignRecipients, campaignTiePreview, memberCompanyTies } from "../lib/campaign-ties";
import { legislatorBySlug, legislators } from "../lib/congress";
import { fec } from "../lib/fec";

describe("campaign ties on the Congress page", () => {
  it("ranks sitting members once, preserves ties at fifth and reconciles each campaign total", () => {
    for (const { slug } of campaignCompanies) {
      const rows = campaignRecipients(slug);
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
    const collins = rows.find((r) => r.member.last === "Collins")!;
    assert.equal(collins.selected.amount, 17000);
    assert.equal(collins.selected.gifts.filter((g) => g.kind === "PAC").length, 1);
    assert.deepEqual(collins.selected.gifts.filter((g) => g.kind === "Personal").map((g) => g.amount), [3500, 3500]);
    assert.ok(rows.every((r) => r.selected.gifts.every((g) => !g.detail.includes("NRSC"))));
    assert.ok(rows.length > 5);
  });

  it("shows only the four matched OpenAI campaigns and excludes independent spending", () => {
    const rows = campaignRecipients("openai");
    assert.equal(rows.length, 4);
    const rounds = rows.find((r) => r.member.last === "Rounds")!;
    assert.ok(fec.independentExpenditures.some((r) => r.candidateId && rounds.member.fec.includes(r.candidateId)));
    for (const { selected } of rows) {
      assert.equal(selected.amount, 3500);
      assert.deepEqual(selected.gifts.map((g) => g.donor), ["Sam Altman"]);
    }
    assert.deepEqual(campaignRecipients("nvidia"), []);
    assert.deepEqual(campaignRecipients("unknown"), []);
  });
});

describe("tech company ties on member profiles", () => {
  const tiesFor = (slug: string) => memberCompanyTies(legislatorBySlug(slug)!.id);

  it("pins matched companies without displacing the five largest totals or changing ranks", () => {
    const ties = tiesFor("brett-guthrie");
    const original = structuredClone(ties);
    const { visible, rest } = campaignTiePreview(ties, 5);
    assert.deepEqual(visible.slice(0, 2).map(t => [t.company.slug, t.rank, t.amount]), [
      ["openai", 9, 3500], ["anthropic", 9, 3500],
    ]);
    assert.deepEqual(visible.slice(2), original.slice(0, 5));
    assert.deepEqual(rest, original.slice(5).filter(t => !["openai", "anthropic"].includes(t.company.slug)));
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
    assert.ok(tiesFor("markwayne-mullin").length > 0);
    assert.equal(tiesFor("maria-cantwell").length, 1);
    assert.deepEqual(tiesFor("amy-klobuchar"), []);
    assert.deepEqual(tiesFor("darline-graham"), []);
  });
});

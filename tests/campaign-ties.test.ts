import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { campaignCompanies, campaignRecipients } from "../lib/campaign-ties";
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

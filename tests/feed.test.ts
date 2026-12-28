import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GET } from "../app/feed.xml/route";
import { POST } from "../app/feed/updates/route";
import { priorityCompanySlugs } from "../lib/company-priority";
import { bills, legislatorById, votes } from "../lib/congress";
import { evidence } from "../lib/evidence";
import { billClients } from "../lib/filing-bills";
import { feedDate, feedItems, feedItemById, feedPage, PAGE_SIZE } from "../lib/feed";
import { snapshot } from "../lib/snapshot";
import { cycleQuery, fec } from "../lib/fec";
import { parseFollows, savedHref } from "../lib/watchlist";

const all = feedItems();
function record(id: string) {
  const item = feedItemById(id);
  assert.ok(item, "Missing " + id);
  return item;
}

// A reviewed item can move off page one as later filings arrive.
function searchRows(filters: Parameters<typeof feedPage>[0]) {
  const { total, rows } = feedPage(filters);
  for (let offset = PAGE_SIZE; offset < total; offset += PAGE_SIZE) {
    rows.push(...feedPage({ ...filters, offset }).rows);
  }
  assert.equal(rows.length, total);
  return rows;
}

describe("activity feed", () => {
  it("lists each verified filing behind a cumulative campaign receipt", () => {
    for (const gift of fec.superPacReceipts) {
      if (!gift.last || gift.amount < 250_000) continue;
      const entry = record("rcpt-" + gift.committeeId + "-" + gift.contributor);
      assert.ok(entry.targets.some(target => target.href === "/money/" + gift.committee + cycleQuery(fec.cycle)));
      for (const url of Object.values(gift.sourceUrls!)) {
        assert.equal(entry.sources.filter(row => row.url === url).length, 1);
      }
      assert.equal(entry.amount, gift.amount);
    }
  });

  it("includes every dated filing, including missing amounts, without duplicate IDs", () => {
    const expected = snapshot.filings.filter((f) => f.posted);
    const actual = all.filter((i) => i.kind === "lobbying");
    assert.equal(actual.length, expected.length);
    assert.equal(new Set(all.map((i) => i.id)).size, all.length);
    for (const filing of expected) {
      const row = record("lda-" + filing.uuid);
      assert.equal(row.date, filing.posted!.slice(0, 10));
      assert.equal(row.source.url, filing.documentUrl);
      assert.ok(row.keys.includes("org:" + filing.companySlug));
      if (filing.amount == null) assert.doesNotMatch(row.title, /\$0\b/);
    }
  });
  it("separates outside firm income from all-issue expenses and cumulative campaign spending", () => {
    const wolf = record("lda-ff1df268-82fc-463f-baba-ebb63c9fa59c");
    assert.match(wolf.title, /^Wolf Strategies reports \$15,000 in lobbying expenses for /);
    assert.equal(wolf.status, "Reported expenses");
    assert.equal(wolf.detailLabel, undefined);
    const mercury = record("lda-62cac228-b504-4184-94fd-bffbb3e0cb0e");
    assert.match(mercury.title, /Mercury.*\$50,000.*income.*OpenAI/);
    assert.match(mercury.details.join(" "), /\$1,530,000.*across all issues.*Do not add/);
    assert.ok(mercury.links.some((link) => link.url.includes("81e83fa3-9a11-4cbd-be37-3032cb4696f4")));
    const spending = record("ie-C00923417-H8NY25105-support");
    assert.match(spending.title, /support.*Morelle.*\$985,529/);
    assert.match(spending.summary, /13 expenditures.*Jun 9.*Oct 26/);
    assert.ok(spending.keys.includes("person:joseph-d-morelle"));
  });
  it("merges actions, retains the original URLs and counts only checked lobbying clients", () => {
    const vote = record("bill-s4784-2026-12-20");
    assert.equal(vote, record("ev-senate-cloture-fails-s4784"));
    assert.equal(vote.status, "Senate vote 340");
    assert.ok(vote.sources.some((s) => s.url.endsWith("_00340.htm")));
    assert.ok(vote.summary.includes(billClients("s4784").size + " lobbying clients"));
    assert.match(vote.details[0], /does not establish/);
    assert.equal(record("ev-hr11244-fails"), record("ev-fy2027-ndaa-fails-without-ai-preemption"));
    assert.equal(record("ev-frontier-act-introduced"), record("bill-hr9925-2026-07-23"));
    assert.equal(record("ev-h200-rule"), record("fr-2026-00789"));
    assert.equal(record("ev-brockman-ltf-2025"), record("rcpt-C00916114-Greg Brockman"));
    assert.equal(record("ev-brockman-ltf-2025"), record("rcpt-C00916114-Greg%20Brockman"));
    assert.equal(feedItemById("bad%"), undefined);
    assert.notEqual(record("ev-brockman-ltf-2025"), record("rcpt-C00916114-Anna Brockman"));
    for (const event of evidence.events) {
      if (!event.sources.length) continue;
      const item = record("ev-" + event.id);
      for (const source of event.sources) assert.ok(item.sources.some((s) => s.url === source.url), event.id);
      assert.equal(item.date, event.date);
    }
    for (const bill of bills) {
      if (!bill.latestAction.date || !bill.summary) continue;
      const item = record("bill-" + bill.slug + "-" + bill.latestAction.date);
      assert.ok([item.title, item.summary, ...item.details].some((text) => text.includes(bill.summary)), bill.slug);
    }
  });
  it("keeps month precision and uses the deadline in the official notice", () => {
    assert.equal(feedDate(record("ev-google-anthropic-series-h-2026").date), "May 2026");
    const notice = record("fr-2026-23539");
    assert.match(notice.summary, /Jan 19, 2027 at 10 a.m. ET/);
    assert.ok(notice.source.url.includes("FR-2026-11-19"));
  });
  it("distinguishes FDA's committee cutoff from the public deadline and uses notice-specific times", () => {
    const fda = record("fr-2026-26039");
    assert.match(fda.summary, /Jan 25, 2027 at 11:59 p.m. ET/);
    assert.match(fda.details.join(" "), /Jan 15, 2027/);
    assert.equal(fda.source.url, "https://www.govinfo.gov/content/pkg/FR-2026-12-22/html/2026-26039.htm");
    assert.match(record("fr-2026-25733").summary, /Feb 16, 2027 at 5 p.m. ET/);
    assert.match(record("fr-2026-23529").summary, /Jan 19, 2027 at 11:59 p.m. ET/);
    assert.match(record("fr-2026-24702").summary, /Dec 28, 2026\.$/);
  });
  it("normalizes punctuation and finds historical bill references after the quarter changes", () => {
    const results = searchRows({ q: "S4784" });
    assert.deepEqual(results, searchRows({ q: "s. 4784" }));
    assert.equal(results.find(row => row.id === "ev-senate-cloture-fails-s4784")?.status, "Senate vote 340");
    assert.ok(searchRows({ q: "6088" }).some(row => row.id === "ev-trump-says-will-sign"));
    assert.ok(feedPage({ q: "hr 8800", kind: "lobbying" }).total > 0);
  });
  it("keeps the feed's order and shows shared updates once across company-filtered pages", () => {
    assert.deepEqual(feedPage({ companies: [] }), feedPage());
    for (const companies of [["nvidia"], ["openai"], ["anthropic"], ["openai", "anthropic"], priorityCompanySlugs]) {
      const expected = all.filter(item => companies.some(slug => item.keys.includes("org:" + slug)));
      const ids: string[] = [];
      for (let offset = 0; offset < expected.length; offset += PAGE_SIZE) {
        const page = feedPage({ companies, offset });
        assert.equal(page.total, expected.length);
        ids.push(...page.rows.map(row => row.id));
      }
      assert.deepEqual(ids, expected.map(item => item.id));
    }
  });
  it("intersects company filters with search, type and followed items and explains related bills once", () => {
    const filters = { companies: ["nvidia"], kind: "legislation", q: "S. 4784" };
    const result = searchRows({ ...filters, following: ["org:nvidia"] });
    const vote = result.find(row => row.id === "ev-senate-cloture-fails-s4784");
    assert.deepEqual(vote?.matched, ["A filing for NVIDIA mentions S. 4784"]);
    assert.equal(feedPage({ ...filters, following: [] }).total, 0);
    assert.equal(feedPage({ ...filters, kind: "campaign" }).total, 0);
  });
  it("serves bounded, non-overlapping pages without shipping the search index or vote rosters", async () => {
    const first = feedPage();
    const request = (body: unknown) => POST(new Request("https://lobbied.org/feed/updates", {
      method: "POST", body: JSON.stringify(body),
    }));
    const response = await request({ offset: PAGE_SIZE });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control")!, /no-store/);
    assert.equal(first.rows.length, PAGE_SIZE);
    assert.ok(JSON.stringify(first).length < 100_000);
    assert.ok(first.rows.every((row) => !("keys" in row || "terms" in row || "matches" in row)));
    const next = await response.json() as typeof first;
    assert.equal(next.rows[0].id, all[PAGE_SIZE].id);
    assert.equal((await request({ following: ["__proto__"] })).status, 400);
    assert.equal((await request({ offset: -1 })).status, 400);
    assert.equal((await request({ kind: "unknown" })).status, 400);
    assert.equal((await request({ companies: "nvidia" })).status, 400);
    assert.equal((await request({ companies: ["unknown"] })).status, 400);
    const filtered = await request({ companies: ["openai"], kind: "lobbying" });
    const expected = feedPage({ companies: ["openai"], kind: "lobbying" });
    assert.equal((await filtered.json()).total, expected.total);
  });
  it("keeps complete source coverage and stable identifiers in RSS", async () => {
    const xml = await (await GET(new Request("https://lobbied.org/feed.xml"))).text();
    assert.equal(xml.match(/<item>/g)?.length, 60);
    assert.doesNotMatch(xml, /Invalid Date|Why it matters:/);
    const entries = xml.split("<item>").slice(1);
    const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
    for (const [i, item] of all.slice(0, 60).entries()) {
      assert.ok(entries[i].includes('<guid isPermaLink="false">' + escape(item.id) + "</guid>"));
      for (const source of item.sources) assert.ok(entries[i].includes(escape(source.url)), item.id);
    }
    assert.ok(record("ev-senate-cloture-fails-s4784").sources.some(s => s.url.includes("vote_119_2_00340.htm")));
    assert.ok(record("ev-trump-says-will-sign").sources.some(s => s.url.includes("BILLS-119s6088enr")));
  });
});

describe("watchlist", () => {
  it("matches a newly introduced bill by sponsor, dated cosponsorships and individual roll calls", () => {
    const following = ["person:greg-landsman"];
    const result = searchRows({ following, q: "H.R. 11497" });
    assert.ok(result.some((row) => row.matched?.includes("Greg Landsman · Bill sponsor")));
    assert.ok(searchRows({ following }).some((row) => row.matched?.some((r) => r.includes("cosponsor"))));
    const vote = votes[0];
    const member = Object.keys(vote.members).map(legislatorById).find(Boolean)!;
    const item = record("vote-" + vote.id);
    assert.ok(item.matches["person:" + member.slug].includes(vote.members[member.id]));
    assert.equal(feedPage({ following: [] }).total, 0);
    assert.ok(feedPage({ following: ["provision:ai-overwatch"] }).total > 0);
  });
  it("preserves legacy saves, deduplicates rows and links to the correct kind of profile", () => {
    const member = { kind: "person", slug: "greg-landsman", name: "Greg Landsman" };
    assert.deepEqual(parseFollows(JSON.stringify([member, null, {}, member])), [member]);
    assert.deepEqual(parseFollows("not JSON"), []);
    assert.equal(savedHref({ ...member, href: "//another.site" }, {}), "/people/greg-landsman");
    assert.equal(savedHref({ kind: "org", name: "Think Big", slug: "think-big" },
      { "org:think-big": "/money/think-big" }), "/money/think-big");
  });
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { insightArchive, insightBySlug } from "../lib/insight-archive";
import { insightMatches } from "../lib/insight-search";
import { researchCard } from "../lib/research-card";
import { searchSite } from "../lib/search";
import { shareMetadata } from "../lib/share-card";
import { parseFollows, savedHref } from "../lib/watchlist";

const entries = insightArchive();

test("the archive lists every reviewed insight once, with matching filings and reporting periods", () => {
  assert.equal(entries.length, 10);
  assert.equal(new Set(entries.map(({ story }) => story.slug)).size, 10);
  for (const { story, summary, periods } of entries) {
    assert.equal(insightBySlug(story.slug)?.story, story);
    assert.equal(summary.count, story.sources.flatMap((s) => s.urls.flat()).length);
    assert.equal(summary.windowLabel, periods[0].label + " – " + periods[3].label);
    assert.ok(!("sources" in summary));
  }
  assert.equal(insightBySlug("unreviewed"), undefined);
  assert.equal(researchCard("insights", "unknown"), undefined);
});

test("story search covers bill number variants, firms, people, clients and filed aliases", () => {
  for (const [query, slug] of [
    ["S 2750", "crossroads-sandbox-act"], ["S.2750", "crossroads-sandbox-act"],
    ["Mehlman", "mehlman-shared-lobbyists"], ["Sean Brady", "mehlman-shared-lobbyists"],
    ["Duck Duck Go", "kevin-joseph-three-clients"], ["Twitter", "kevin-joseph-three-clients"],
    ["X", "kevin-joseph-three-clients"], ["Siemens", "akin-gump-tiber-creek"],
  ]) {
    assert.ok(insightMatches(insightBySlug(slug)!.summary, query), query);
    assert.ok(searchSite(query).some(({ hits }) => hits.some((h) => h.href === "/research/insights/" + slug)), query);
  }
  assert.equal(entries.filter(({ summary }) => insightMatches(summary, "X")).length, 1);
});

test("saved stories and branded previews point to the same stable research URL", () => {
  for (const { story: { slug, headline } } of entries) {
    const path = "/research/insights/" + slug;
    const bookmark = { kind: "insight", slug, name: headline, href: "//example.org" };
    const saved = parseFollows(JSON.stringify([bookmark, bookmark]));
    assert.equal(saved.length, 1);
    assert.equal(savedHref(saved[0], {}), path);
    const card = researchCard("insights", slug)!;
    assert.equal(card.headline, headline);
    const meta = shareMetadata(card);
    assert.equal(meta.alternates?.canonical, path);
    assert.equal(meta.openGraph?.url, path);
    assert.deepEqual(meta.twitter?.images, meta.openGraph?.images);
    const [image] = meta.openGraph?.images as { url: string }[];
    assert.ok(image.url.startsWith("/share/insights/" + slug + ".jpg"));
  }
});

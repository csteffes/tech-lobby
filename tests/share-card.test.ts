import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { test } from "node:test";
import sharp from "sharp";
import { bills, legislators } from "../lib/congress";
import { firmsForScope } from "../lib/firms";
import { researchCard } from "../lib/research-card";
import { snapshot } from "../lib/snapshot";
import { shareCard, shareMetadata } from "../lib/share-card";
import { sitePreview, siteShareMetadata } from "../lib/site-preview";

test("the flagship image is an undated, static JPEG for every social preview", async () => {
  assert.equal(sitePreview.url, "/lobbied-home-v2.jpg");
  const { width, height, format } = await sharp("public" + sitePreview.url).metadata();
  assert.deepEqual([width, height, format], [1200, 630, "jpeg"]);
  assert.ok(statSync("public" + sitePreview.url).size < 500_000);
  for (const { openGraph, twitter } of [siteShareMetadata(), siteShareMetadata("/")]) {
    for (const preview of [openGraph, twitter]) {
      assert.equal(preview.title, "Lobbied");
      assert.deepEqual(preview.images, [sitePreview]);
      assert.doesNotMatch(preview.description + sitePreview.alt, /\d{4}/);
    }
  }
});

test("profiles retain their own page titles and destinations with one shared card", () => {
  for (const [section, records] of Object.entries({ companies: snapshot.companies, bills, people: legislators, firms: firmsForScope("all") })) {
    for (const record of records) {
      const card = shareCard(section, record.slug) ?? researchCard(section, record.slug);
      assert.ok(card, record.slug);
      assert.equal(card.headline, "name" in record ? record.name : record.title);
      const metadata = shareMetadata(card);
      const path = "/" + section + "/" + record.slug;
      assert.equal(metadata.alternates?.canonical, path);
      assert.deepEqual(metadata.openGraph, siteShareMetadata(path).openGraph);
      assert.deepEqual(metadata.twitter, siteShareMetadata(path).twitter);
      if ("label" in record) {
        assert.ok(card.title.startsWith(record.label) && card.detail.startsWith(record.label));
      } else {
        assert.equal(metadata.title, card.headline + " · Lobbied");
      }
    }
  }
  assert.equal(shareCard("companies", "missing-company"), undefined);
  assert.equal(shareCard("people", "openai"), undefined);
  assert.equal(shareCard("unknown", "hr1"), undefined);
});

test("company disclosures, matching bill titles and former or at-large members stay distinct", () => {
  const fedex = shareCard("companies", "fedex")!;
  assert.equal(fedex.headline, "FedEx");
  assert.equal(shareMetadata(fedex).title, "FedEx · Lobbied");
  assert.match(shareCard("companies", "openai")!.detail, /filings mentioning AI/);
  assert.match(shareCard("people", "maria-cantwell")!.detail, /Democrat.*WA.*Senate/);
  assert.match(shareCard("people", "joe-manchin-iii")!.detail, /Independent.*Former/);
  assert.match(shareCard("people", "aumua-amata-coleman-radewagen")!.detail, /AS at-large/);
  const house = shareCard("bills", "hr5885")!;
  const senate = shareCard("bills", "s3150")!;
  assert.equal(house.headline, senate.headline);
  assert.notEqual(house.title, senate.title);
  assert.notEqual(house.detail, senate.detail);
});

test("all research sections share the same image and caption, even for dated records", () => {
  for (const [section, slug] of [
    ["companies", "openai"], ["companies", "amd"], ["bills", "s5981"], ["people", "jes-s-g-chuy-garcia"],
    ["firms", "invariant-llc"], ["nonprofits", "public-knowledge"], ["money", "leading-the-future"],
    ["objectives", "nvidia-oppose-gain-ai"], ["timelines", "anthropic-export-controls"],
    ["provisions", "ai-overwatch"], ["burdens", "overwatch-s6088"], ["feed", "ev-trump-says-will-sign"],
  ]) {
    const card = shareCard(section, slug) ?? researchCard(section, slug);
    assert.ok(card, slug);
    const meta = shareMetadata(card);
    assert.deepEqual(meta.openGraph?.images, [sitePreview]);
    assert.deepEqual(meta.twitter?.images, [sitePreview]);
    assert.equal(meta.openGraph?.title, "Lobbied");
    assert.equal(meta.twitter?.title, "Lobbied");
    assert.equal(meta.openGraph?.description, siteShareMetadata().openGraph.description);
  }
});

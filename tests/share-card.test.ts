import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parse } from "opentype.js";
import sharp from "sharp";
import displayNames from "../data/company-display-names.json";
import { bills, legislators } from "../lib/congress";
import { firmsForScope } from "../lib/firms";
import { researchCard } from "../lib/research-card";
import { snapshot } from "../lib/snapshot";
import { shareCard, shareMetadata } from "../lib/share-card";
import { fitHeadline, renderShareImage } from "../lib/share-image";

test("every profile links to a distinct, page-specific preview and keeps its identity", () => {
  const font = parse(Uint8Array.from(readFileSync("node_modules/@fontsource/archivo/files/archivo-latin-800-normal.woff")).buffer);
  const images = new Set<string>();
  for (const [section, records] of Object.entries({ companies: snapshot.companies, bills, people: legislators })) {
    for (const record of records) {
      const card = shareCard(section, record.slug)!;
      assert.equal(card.headline, "name" in record ? record.name : record.title);
      const metadata = shareMetadata(card);
      const path = "/" + section + "/" + record.slug;
      assert.equal(metadata.openGraph?.url, path);
      assert.equal(metadata.openGraph?.title, metadata.twitter?.title);
      assert.deepEqual(metadata.openGraph?.images, metadata.twitter?.images);
      const [image] = metadata.openGraph?.images as { url: string; alt: string }[];
      const renamed = section === "companies" && Object.hasOwn(displayNames, record.slug);
      assert.equal(image.url, "/share" + path + (renamed ? ".jpg?v=3" : ".jpg?v=2"));
      assert.ok(!images.has(image.url) && image.alt.includes(card.detail));
      images.add(image.url);
      const layout = fitHeadline(font, card.headline, Boolean(card.logo));
      assert.ok(layout.lines.length <= 4 && layout.lines.length * layout.size <= 248);
      if ("label" in record) {
        assert.ok(card.title.startsWith(record.label) && card.detail.startsWith(record.label));
      } else {
        assert.equal(layout.lines.join(" "), card.headline);
      }
    }
  }
  assert.equal(shareCard("companies", "missing-company"), undefined);
  assert.equal(shareCard("people", "openai"), undefined);
  assert.equal(shareCard("unknown", "hr1"), undefined);
});

test("all firm names fit their preview and have glyphs for every letter", () => {
  const load = (subset: string) => parse(Uint8Array.from(readFileSync(
    "node_modules/@fontsource/archivo/files/archivo-" + subset + "-800-normal.woff",
  )).buffer);
  const font = load("latin");
  const extended = load("latin-ext");
  for (const { name } of firmsForScope("all")) {
    assert.ok([...name].every(c => font.charToGlyphIndex(c) || extended.charToGlyphIndex(c)), name);
    assert.equal(fitHeadline(font, name, false, extended).lines.join(" "), name);
  }
});

test("company disclosures, matching bill titles and former or at-large members stay distinct", () => {
  const fedex = shareCard("companies", "fedex")!;
  assert.equal(fedex.headline, "FedEx");
  assert.equal(shareMetadata(fedex).openGraph?.title, "FedEx · Federal lobbying");
  assert.equal(shareCard("companies", "openai")?.logo, "/logos/openai.png");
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

test("every custom card type includes the site flag and wordmark", async () => {
  for (const [section, slug] of [
    ["companies", "openai"], ["companies", "amd"], ["bills", "s5981"], ["people", "jes-s-g-chuy-garcia"],
    ["firms", "invariant-llc"], ["nonprofits", "public-knowledge"], ["money", "leading-the-future"],
    ["objectives", "nvidia-oppose-gain-ai"], ["timelines", "anthropic-export-controls"],
    ["provisions", "ai-overwatch"], ["burdens", "overwatch-s6088"], ["feed", "ev-trump-says-will-sign"],
  ]) {
    const card = shareCard(section, slug) ?? researchCard(section, slug);
    assert.ok(card, slug);
    const meta = shareMetadata(card);
    const [image] = meta.openGraph?.images as { url: string }[];
    assert.equal(image.url, `/share/${section}/${slug}.jpg?v=${section === "firms" ? 3 : 2}`);
    assert.deepEqual(meta.twitter?.images, meta.openGraph?.images);
    const bytes = await renderShareImage(card);
    const { width, height, format } = await sharp(bytes).metadata();
    assert.deepEqual([width, height, format], [1200, 630, "jpeg"]);
    assert.ok(bytes.length < 500_000);

    // Check for the red stripes and white type in the rendered header, away from the subject.
    const header = await sharp(bytes).extract({ left: 110, top: 74, width: 400, height: 52 }).raw().toBuffer();
    let red = 0, white = 0;
    for (let i = 0; i < header.length; i += 3) {
      const x = (i / 3) % 400;
      if (x < 100 && header[i] > 140 && header[i + 1] < 80 && header[i + 2] < 100) red++;
      if (x > 110 && Math.min(header[i], header[i + 1], header[i + 2]) > 230) white++;
    }
    assert.ok(red > 1000 && white > 3000, `Missing branding on ${slug}`);
  }
});

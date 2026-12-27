import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse, type Font } from "opentype.js";
import sharp from "sharp";
import type { ShareCard } from "@/lib/share-card";

const flagWidth = 99;

// Use the same local artwork and type on every request, including cold starts
// without network access. Font outlines also make wrapping independent of the OS.
async function assets() {
  const [art, flag, bold, extended, medium] = await Promise.all([
    readFile(join(process.cwd(), "app/opengraph-image.jpg")),
    sharp(join(process.cwd(), "public/flag.svg")).resize(flagWidth).png().toBuffer(),
    readFile(join(process.cwd(), "node_modules/@fontsource/archivo/files/archivo-latin-800-normal.woff")),
    readFile(join(process.cwd(), "node_modules/@fontsource/archivo/files/archivo-latin-ext-800-normal.woff")),
    readFile(join(process.cwd(), "node_modules/@fontsource/archivo/files/archivo-latin-600-normal.woff")),
  ]);
  return {
    art, flag, heading: parse(Uint8Array.from(bold).buffer),
    extended: parse(Uint8Array.from(extended).buffer), body: parse(Uint8Array.from(medium).buffer),
  };
}
let loaded: ReturnType<typeof assets> | undefined;

const left = 110;
const column = 566;
const tracking = { letterSpacing: -0.025 };

function text(font: Font, value: string, size: number, x: number, baseline: number, color = "#fff", spacing = tracking) {
  const path = font.getPath(value, x, baseline, size, spacing);
  return `<path fill="${color}" d="${path.toPathData(2)}"/>`;
}

function wordmark(heading: Font) {
  // Match the header's Archivo tracking and align the cap height with the flag.
  const spacing = { letterSpacing: -1.2 / 22 };
  const x = left + flagWidth + 18;
  const dotX = x + heading.getAdvanceWidth("Lobbied", 70, spacing);
  return text(heading, "Lobbied", 70, x, 125, "#fff", spacing)
    + text(heading, ".", 70, dotX, 125, "#386eff", spacing);
}

// Archivo ships letters such as the ē in PhrónēsisDC in a separate font.
// Use the same runs for measuring and drawing so accented names still fit.
function runs(font: Font, value: string, extended?: Font) {
  if (!extended || !/[\u0100-\u024f]/.test(value)) return [{ font, value }];
  return value.split(/([\u0100-\u024f]+)/).filter(Boolean).map(part => ({
    font: extended.charToGlyphIndex(part[0]) && !font.charToGlyphIndex(part[0]) ? extended : font,
    value: part,
  }));
}

// Fit complete names first. Long legislative titles use a word-boundary
// excerpt, always accompanied by their exact House or Senate reference.
export function fitHeadline(font: Font, value: string, hasLogo: boolean, extended?: Font) {
  const inset = hasLogo ? 134 : 0;
  const width = column - inset;
  const words = value.split(/\s+/);
  for (let size = 112; size >= 40; size -= 2) {
    const measure = (s: string) => runs(font, s, extended)
      .reduce((width, run) => width + run.font.getAdvanceWidth(run.value, size, tracking), 0);
    const fits = (s: string) => measure(s) <= width;
    const lines: string[] = [];
    const limit = Math.min(4, Math.floor(248 / size));
    let row = "";
    for (const word of words) {
      const next = row ? row + " " + word : word;
      if (fits(next)) {
        row = next;
      } else {
        if (row) lines.push(row);
        row = word;
        if (lines.length >= limit || !fits(word)) break;
      }
    }
    if (lines.length < limit && fits(row)) {
      // Avoid leaving a short word such as "Act" on a line by itself.
      const previous = lines.at(-1);
      if (previous && measure(row) < measure(previous) / 2) {
        const split = previous.lastIndexOf(" ");
        const next = previous.slice(split + 1) + " " + row;
        if (split > 0 && fits(next)) {
          lines[lines.length - 1] = previous.slice(0, split);
          row = next;
        }
      }
      return { lines: [...lines, row], size, inset };
    }
    if (size === 40) {
      // Also handle a single unbroken word wider than the entire column.
      if (lines.length < limit) lines.push(row);
      let last = lines.pop()!;
      while (!fits(last + "…")) last = last.replace(/\s+\S+$|.$/, "");
      return { lines: [...lines, last + "…"], size, inset };
    }
  }
  throw new Error("Missing headline layout");
}

async function logoFor(src?: string) {
  if (!src || src.endsWith(".ico")) return;
  // Only the checked-in logo manifest supplies these paths.
  try {
    return await sharp(join(process.cwd(), "public", src))
      .resize(84, 84, { fit: "contain", background: "white" }).png().toBuffer();
  } catch {
    return undefined;
  }
}

export async function renderShareImage(card: ShareCard) {
  const [{ art, flag, heading, extended, body }, logo] = await Promise.all([loaded ??= assets(), logoFor(card.logo)]);
  const { lines, size, inset } = fitHeadline(heading, card.headline, Boolean(logo), extended);
  const firstBaseline = 313 - (lines.length - 1) * size / 2 + size * 0.34;
  const headline = lines.map((line, i) => {
    let x = left + inset;
    return runs(heading, line, extended).map(run => {
      const path = text(run.font, run.value, size, x, firstBaseline + i * size);
      x += run.font.getAdvanceWidth(run.value, size, tracking);
      return path;
    }).join("");
  }).join("");
  const detailX = left + (card.party ? 37 : 0);
  const color = card.party === "Democrat" ? "#5789ff" : card.party === "Republican" ? "#ff646e" : "#c0cadf";
  const detailSize = Math.min(43, (left + column - detailX) / body.getAdvanceWidth(card.detail, 1, tracking));
  const overlay = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
    <defs><linearGradient id="ink">
      <stop offset="0" stop-color="#010727"/>
      <stop offset=".57" stop-color="#010622"/>
      <stop offset=".69" stop-color="#010622" stop-opacity="0"/>
    </linearGradient></defs>
    <rect width="1200" height="630" fill="url(#ink)"/>
    ${wordmark(heading)}
    ${logo ? `<rect x="${left}" y="258" width="110" height="110" rx="23" fill="#fff"/>` : ""}
    ${headline}
    ${card.party ? `<circle cx="${left + 10}" cy="${521 - detailSize * 0.32}" r="10" fill="${color}"/>` : ""}
    ${text(body, card.detail, detailSize, detailX, 521, "#a9c6ff")}
  </svg>`;
  return sharp(art)
    .composite([
      { input: Buffer.from(overlay) },
      { input: flag, left, top: 74 },
      ...(logo ? [{ input: logo, left: left + 13, top: 271 }] : []),
    ])
    .jpeg({ quality: 91, chromaSubsampling: "4:4:4" })
    .toBuffer();
}

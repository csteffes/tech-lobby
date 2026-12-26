const AI_MATCH =
  /artificial intelligence|machine learning|generative ai|large language models?|foundation models?|\bllms?\b|\bAI\b/gi;

export type ExcerptPart = { text: string; match: boolean };

export function findAiMatch(text: string): { index: number; length: number } | null {
  AI_MATCH.lastIndex = 0;
  const found = AI_MATCH.exec(text);
  if (!found || found.index == null) return null;
  return { index: found.index, length: found[0].length };
}

/** Window around the first AI match so the excerpt shows why the filing was kept. */
export function excerptAroundMatch(text: string, radius = 140): { window: string; parts: ExcerptPart[]; matched: boolean } {
  const source = text || "";
  if (!source) return { window: "", parts: [], matched: false };
  const hit = findAiMatch(source);
  if (!hit) {
    const clipped = source.length > radius * 2 ? `${source.slice(0, radius * 2)}…` : source;
    return { window: clipped, parts: [{ text: clipped, match: false }], matched: false };
  }
  const start = Math.max(0, hit.index - radius);
  const end = Math.min(source.length, hit.index + hit.length + radius);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < source.length ? "…" : "";
  const slice = source.slice(start, end);
  const parts: ExcerptPart[] = [];
  if (prefix) parts.push({ text: prefix, match: false });
  const localIndex = hit.index - start;
  if (localIndex > 0) parts.push({ text: slice.slice(0, localIndex), match: false });
  parts.push({ text: slice.slice(localIndex, localIndex + hit.length), match: true });
  if (localIndex + hit.length < slice.length) {
    parts.push({ text: slice.slice(localIndex + hit.length), match: false });
  }
  if (suffix) parts.push({ text: suffix, match: false });
  return { window: `${prefix}${slice}${suffix}`, parts, matched: true };
}

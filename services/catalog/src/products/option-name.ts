export type OptionName = { tokens: string[]; piece: string };

const NAMED = String.raw`\b(?:cal(?:ifornia)?\.? king|super king|king|queen|full|double|twin xl|twin|single)\b`;
const MEASURED = String.raw`\d+(?:\.\d+)?\s*(?:"|”|″|'|′|’|in\b|inch(?:es)?\b|cm\b|ft\b)`;
const SIZE = new RegExp(`${NAMED}|${MEASURED}`, "giu");
const SLICE_CHARS = 400;

export function readOptionName(title: string | null): OptionName {
  for (const part of (title ?? "").split(" / ")) {
    const tokens = [...part.matchAll(SIZE)].map(([token]) => canonical(token));
    if (tokens.length > 0) {
      return { tokens, piece: withoutSize(part) };
    }
  }
  return { tokens: [], piece: "" };
}

export function textAboutEachSize(text: string, sizes: ReadonlySet<string>): Map<string, string> {
  const marks = [...text.matchAll(SIZE)]
    .map(({ 0: token, index }) => ({ token: canonical(token), index }))
    .filter(({ token }) => sizes.has(token));
  const slices = new Map<string, string>();
  for (const [position, { token, index }] of marks.entries()) {
    const nextSize = marks[position + 1]?.index ?? Infinity;
    const slice = text.slice(index, Math.min(nextSize, index + SLICE_CHARS));
    slices.set(token, `${slices.get(token) ?? ""}\n${slice}`);
  }
  return slices;
}

function canonical(token: string): string {
  return token
    .toLowerCase()
    .replaceAll(/[”″]|\s*in(?:ch(?:es)?)?$/gu, '"')
    .replaceAll(/[′’]/gu, "'")
    .replace(/^cal\.? /u, "california ")
    .replaceAll(/(?<=\d)\s+/gu, "");
}

function withoutSize(part: string): string {
  return part
    .replaceAll(SIZE, "")
    .replaceAll(/[^a-z]+/giu, " ")
    .trim()
    .toLowerCase();
}

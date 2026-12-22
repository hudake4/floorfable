export type Label = "w" | "d" | "h" | "l" | "round";

export const NUMBER = String.raw`\d{1,4}(?:\.\d+)?(?:[ -]\d{1,2}/\d{1,2})?|\d{1,2}/\d{1,2}`;
export const NOT_CSS = String.raw`(?!\d|\.\d|\s*(?:%|px\b|r?em\b|v[hw]\b|lbs?\b|kg\b))`;
export const UNIT = String.raw`"|'|in(?:ch(?:es)?)?\b|ft\b|feet\b|foot\b|cm\b|mm\b|(?:centi|milli)?met(?:er|re)s?\b`;

const LABELS = new Map<string, Label>([
  ["w", "w"],
  ["wide", "w"],
  ["width", "w"],
  ["d", "d"],
  ["deep", "d"],
  ["depth", "d"],
  ["h", "h"],
  ["high", "h"],
  ["tall", "h"],
  ["height", "h"],
  ["l", "l"],
  ["long", "l"],
  ["length", "l"],
  ["dia", "round"],
  ["diam", "round"],
  ["diameter", "round"],
]);

const NOT_THE_WHOLE =
  /\b(?:seat|arm|armrest|leg|legs|cushion|pillow|box|package|packaging|carton|shipping|mattress|interior|inside|inner|clearance|opening|drawer|shelf|door|between|weight|room|space)\b[^\n]*$/iu;

const LOOK_BACK = 40;

export function labelNamed(word: string | undefined): Label | null {
  return LABELS.get((word ?? "").toLowerCase()) ?? null;
}

export function textBefore(text: string, index: number): string {
  return text.slice(Math.max(0, index - LOOK_BACK), index);
}

export function isAboutAPart(before: string): boolean {
  return NOT_THE_WHOLE.test(before);
}

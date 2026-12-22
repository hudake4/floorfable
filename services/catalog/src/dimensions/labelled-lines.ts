import type { Dimensions } from "../size.ts";
import { isAboutAPart, labelNamed, NOT_CSS, NUMBER, textBefore, UNIT } from "./grammar.ts";
import type { Label } from "./grammar.ts";
import { readMeasured, toCm, unitNamed } from "./measure.ts";
import type { Unit } from "./measure.ts";
import { Mentions, mentionsFor, orient } from "./shape.ts";
import type { Shape, Side } from "./shape.ts";

type Found = Record<Side | "length" | "diameter" | "backHeight", Mentions>;

const MEASURES: Readonly<Record<Label, keyof Found>> = {
  w: "width",
  d: "depth",
  h: "height",
  l: "length",
  round: "diameter",
};

const LABEL_FIRST = new RegExp(
  String.raw`(?<![\w])(?<before>(?:[a-z]+[ -]){0,2})(?<label>width|depth|height|length|diameter)\s*(?:\(\s*(?<header>inch(?:es)?|in|cm|mm)\.?\s*\))?\s*[:=\-]?\s*(?<number>${NUMBER})${NOT_CSS}\s*(?<unit>${UNIT})?`,
  "giu",
);
const NUMBER_FIRST = new RegExp(
  String.raw`(?<![\w./])(?<number>${NUMBER})\s*(?<unit>${UNIT})\s*(?<label>wide|width|deep|depth|tall|high|height|long|length)\b(?!\s*[:=\(]|\s*-?\s*\d)`,
  "giu",
);
const LIMIT_BEFORE = /\b(?:to|than|from|least|x)\s*$/iu;
const CHOICE_AFTER = /^\s*(?:or|to|\/|,|–|-)\s*\d/iu;
const LOOK_AHEAD = 20;

const PART_WORDS = new Set([
  "seat",
  "arm",
  "armrest",
  "leg",
  "legs",
  "cushion",
  "pillow",
  "box",
  "package",
  "packaging",
  "carton",
  "shipping",
  "mattress",
  "interior",
  "inside",
  "inner",
  "clearance",
  "opening",
  "drawer",
  "shelf",
  "door",
  "between",
  "weight",
  "floor",
  "to",
  "from",
  "chaise",
  "armless",
  "headboard",
  "footboard",
  "back",
  "min",
  "max",
  "minimum",
  "maximum",
  "adjustable",
  "extended",
  "extension",
  "folded",
  "unfolded",
  "leaf",
  "top",
  "tabletop",
]);

export function readLabelledLines(text: string, fallback: Unit, shape: Shape): Dimensions {
  const found: Found = {
    ...mentionsFor(shape),
    length: new Mentions(),
    diameter: new Mentions(),
    backHeight: new Mentions(),
  };
  readNumbersFirst(text, found);
  readLabelsFirst(text, fallback, found);

  const round = found.diameter.agreed();
  const { width, depth } = orient(
    { width: found.width.agreed(), depth: found.depth.agreed(), length: found.length.agreed() },
    shape,
  );
  return {
    widthCm: width ?? round,
    depthCm: depth ?? round,
    heightCm: found.height.agreed() ?? found.backHeight.agreed(),
  };
}

function readNumbersFirst(text: string, found: Found): void {
  for (const { groups, index } of text.matchAll(NUMBER_FIRST)) {
    const before = textBefore(text, index);
    const { value, unit } = readMeasured(groups);
    if (value !== null && unit && !isAboutAPart(before) && !LIMIT_BEFORE.test(before)) {
      mentionsOf(found, groups?.label).add(toCm(value, unit));
    }
  }
}

function readLabelsFirst(text: string, fallback: Unit, found: Found): void {
  for (const { 0: line, groups, index } of text.matchAll(LABEL_FIRST)) {
    const end = index + line.length;
    const { value, unit } = readMeasured(groups);
    const isOneOfSeveral = CHOICE_AFTER.test(text.slice(end, end + LOOK_AHEAD));
    if (value !== null && !isOneOfSeveral) {
      const cm = toCm(value, unit ?? unitNamed(groups?.header) ?? fallback);
      addLabelled(found, { cm, words: wordsIn(groups?.before), label: groups?.label });
    }
  }
}

function wordsIn(text = ""): string[] {
  return text.toLowerCase().split(/[ -]+/u).filter(Boolean);
}

function addLabelled(
  found: Found,
  { cm, words, label }: { cm: number; words: readonly string[]; label: string | undefined },
): void {
  const partWords = words.filter((word) => PART_WORDS.has(word));
  if (partWords.length === 0) {
    mentionsOf(found, label).add(cm);
  } else if (labelNamed(label) === "h" && words.at(-1) === "back" && partWords.every((word) => word === "back")) {
    found.backHeight.add(cm);
  }
}

function mentionsOf(found: Found, label: string | undefined): Mentions {
  return found[MEASURES[labelNamed(label) ?? "l"]];
}

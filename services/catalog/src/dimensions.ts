import type { Dimensions } from "./types.ts";

/**
 * Pulls a product's size out of free text such as `84"W x 36"D x 32"H`, `Overall width: 84 in` or
 * `Dimensions: 213 x 91 x 81 cm`. Sizes come back in centimetres.
 *
 * It would rather say nothing than guess. When a text lists several sizes that disagree (a sofa that
 * comes in three lengths) or labels a number as the seat, the arm or the box, that number is left out.
 */

/** Goes up whenever a change here could give a different size, so sizes saved by an older reader are read again. */
export const PARSER_VERSION = 2;

const CM_PER = { in: 2.54, ft: 30.48, cm: 1, mm: 0.1, m: 100 } as const;
type Unit = keyof typeof CM_PER;
export type DefaultUnit = "in" | "cm";

/** What a product's category tells us about how to read its size. */
export type Shape = {
  /** Things you lie on: the length runs front to back, so it is the depth, and the width is the narrow side. */
  lengthwise?: boolean;
  /** Rugs are thinner, and mirrors shallower, than anything else worth believing. */
  minHeightCm?: number;
  minDepthCm?: number;
};

/** Anything outside this isn't a piece of furniture: it is a typo, a weight or a ceiling height. */
const MIN_CM = 10;
const MAX_CM = 700;
/** Two mentions closer than this count as the same size. */
const AGREE_CM = 1;

const FRACTIONS: Record<string, string> = {
  "½": " 1/2",
  "¼": " 1/4",
  "¾": " 3/4",
  "⅓": " 1/3",
  "⅔": " 2/3",
  "⅛": " 1/8",
  "⅜": " 3/8",
  "⅝": " 5/8",
  "⅞": " 7/8",
};

/** `8'10"` and `5 ft 3 in` are one length written in two units. */
const COMPOUND =
  /(?<![\d.])(\d{1,2})\s*(?:'|ft\b\.?|feet\b|foot\b)\s*-?\s*(\d{1,2}(?:\.\d+)?)(?:[ -](\d{1,2})\/(\d{1,2}))?\s*(?:"|in(?:ch(?:es)?)?\b)/gi;

function clean(text: string): string {
  return text
    .replaceAll(/[½¼¾⅓⅔⅛⅜⅝⅞]/g, (f) => FRACTIONS[f]!)
    .replaceAll(/[   ]/g, " ")
    .replaceAll(/[′‘’]/g, "'")
    .replaceAll(/''|[″“”]/g, '"')
    .replaceAll(/[×✕]/g, " x ")
    .replaceAll(COMPOUND, (_, feet: string, inches: string, top?: string, bottom?: string) => {
      const total = Number(feet) * 12 + Number(inches) + (top ? Number(top) / Number(bottom) : 0);
      return `${Math.round(total * 100) / 100}"`;
    });
}

const NUM = String.raw`\d{1,4}(?:\.\d+)?(?:[ -]\d{1,2}/\d{1,2})?|\d{1,2}/\d{1,2}`;
/** A number that goes on, or is a share of the screen, is not a measurement: `width: 100%`, `height: 40px`. */
const NOT_CSS = String.raw`(?!\d|\.\d|\s*(?:%|px\b|r?em\b|v[hw]\b|lbs?\b|kg\b))`;
const UNIT = String.raw`"|'|in(?:ch(?:es)?)?\b|ft\b|feet\b|foot\b|cm\b|mm\b|(?:centi|milli)?met(?:er|re)s?\b`;
const LABEL = String.raw`width|wide|depth|deep|height|high|tall|length|long|diameter|diam|dia|w|d|h|l`;

/** One number with an optional unit and an optional label on either side: `84"W`, `W 84"`, `84 in`. */
const ITEM = String.raw`(?:(?<pre>${LABEL})\b\.?\s*[:=]?\s*)?(?<num>${NUM})${NOT_CSS}\s*(?<unit>${UNIT})?\s*(?:(?<post>${LABEL})\b)?`;
const ITEM_PLAIN = ITEM.replaceAll(/\(\?<\w+>/g, "(?:");
const EXPRESSION = new RegExp(String.raw`(?<![\w.])${ITEM_PLAIN}(?:\s*x\s*${ITEM_PLAIN}){1,2}(?![\w%])`, "gi");
const ITEM_ONLY = new RegExp(`^${ITEM}$`, "i");

/** Words that turn a size into the size of a part, a package or a mattress rather than the whole piece. */
const NOT_THE_WHOLE =
  /\b(seat|arm|armrest|leg|legs|cushion|pillow|box|package|packaging|carton|shipping|mattress|interior|inside|inner|clearance|opening|drawer|shelf|door|between|weight|room|space)\b[^\n]*$/i;

type Key = "width" | "depth" | "height";
type Label = "w" | "d" | "h" | "l" | "round";

function toNumber(raw: string): number | null {
  const parts = /^(\d+(?:\.\d+)?)?(?:[ -](\d+)\/(\d+)|^(\d+)\/(\d+))?$/.exec(raw.trim());
  if (!parts) {
    return null;
  }
  const whole = parts[1] ? Number.parseFloat(parts[1]) : 0;
  const fraction = parts[2] ? Number(parts[2]) / Number(parts[3]) : parts[4] ? Number(parts[4]) / Number(parts[5]) : 0;
  const value = whole + (Number.isFinite(fraction) ? fraction : 0);
  return value > 0 ? value : null;
}

function unitName(raw: string | undefined): Unit | null {
  if (!raw) {
    return null;
  }
  const unit = raw.toLowerCase();
  if (unit === '"' || unit.startsWith("in")) {
    return "in";
  }
  if (unit === "'" || unit.startsWith("f")) {
    return "ft";
  }
  if (unit === "cm" || unit.startsWith("centi")) {
    return "cm";
  }
  if (unit === "mm" || unit.startsWith("milli")) {
    return "mm";
  }
  return unit.startsWith("met") ? "m" : null;
}

const toCm = (value: number, unit: Unit) => Math.round(value * CM_PER[unit] * 10) / 10;
const plausible = (cm: number, min = MIN_CM) => cm >= min && cm <= MAX_CM;

function labelOf(word: string | undefined): Label | null {
  if (!word) {
    return null;
  }
  const first = word.toLowerCase();
  if (first.startsWith("dia")) {
    return "round";
  }
  if (first === "w" || first === "wide" || first === "width") {
    return "w";
  }
  if (first === "d" || first === "deep" || first === "depth") {
    return "d";
  }
  if (first === "h" || first === "high" || first === "tall" || first === "height") {
    return "h";
  }
  return "l";
}

/** Every size a text mentions for one direction, so that conflicting mentions can be spotted. */
class Series {
  private readonly seen: number[] = [];
  private readonly min: number | undefined;

  constructor(min?: number) {
    this.min = min;
  }

  add(cm: number) {
    if (plausible(cm, this.min)) {
      this.seen.push(cm);
    }
  }

  get silent() {
    return this.seen.length === 0;
  }

  /** The size all mentions agree on, or null when nothing was said or they disagree. */
  agreed(): number | null {
    const [first, ...rest] = this.seen;
    if (first === undefined) {
      return null;
    }
    return rest.every((cm) => Math.abs(cm - first) <= AGREE_CM) ? first : null;
  }
}

const seriesFor = (shape: Shape): Record<Key, Series> => ({
  width: new Series(),
  depth: new Series(shape.minDepthCm),
  height: new Series(shape.minHeightCm),
});

/** The one place that decides which side is the width, so every way of writing a size gives the same answer. */
function orient(
  w: number | null,
  d: number | null,
  l: number | null,
  shape: Shape,
): { width: number | null; depth: number | null } {
  if (l === null) {
    return { width: w, depth: d };
  }
  if (shape.lengthwise) {
    return { width: w ?? d, depth: l };
  }
  if (d !== null) {
    return { width: w ?? l, depth: d };
  }
  if (w === null) {
    return { width: l, depth: null };
  }
  return { width: Math.max(w, l), depth: Math.min(w, l) };
}

const AXIS = "width|depth|height|length|w|d|h|l";
const ORDER_HEADER = new RegExp(String.raw`\b(${AXIS})\s*x\s*(${AXIS})(?:\s*x\s*(${AXIS}))?\b[^\d\n]{0,12}$`, "i");

/** "W x D x H" written ahead of the numbers, as labels in that order. */
function headerOrder(before: string): Label[] | null {
  const hit = ORDER_HEADER.exec(before);
  return hit
    ? hit
        .slice(1)
        .filter(Boolean)
        .map((word) => labelOf(word)!)
    : null;
}

/** Reads `84"W x 36"D x 32"H` and its relatives. */
function readExpressions(text: string, into: Record<Key, Series>, shape: Shape, fallback: Unit) {
  for (const hit of text.matchAll(EXPRESSION)) {
    const before = text.slice(Math.max(0, hit.index - 40), hit.index);
    if (NOT_THE_WHOLE.test(before)) {
      continue;
    }

    const items = hit[0]
      .split(/\s*x\s*/i)
      .map((piece) => ITEM_ONLY.exec(piece.trim()))
      .map((m) =>
        m?.groups
          ? {
              value: toNumber(m.groups.num!),
              unit: unitName(m.groups.unit),
              label: labelOf(m.groups.pre ?? m.groups.post),
            }
          : null,
      );
    if (items.some((item) => !item || item.value === null)) {
      continue;
    }
    const parsed = items as { value: number; unit: Unit | null; label: Label | null }[];

    // "Dimensions (W x D x H, cm): 200 x 90 x 80" says the order and the unit ahead of the numbers.
    const order = headerOrder(before);
    if (order?.length === parsed.length && parsed.every((item) => !item.label)) {
      parsed.forEach((item, i) => (item.label = order[i]!));
    }
    const headerUnit = unitName(/\b(?:inch(?:es)?|in|cm|mm)\b(?=[^()\n]{0,3}\)\s*:?\s*$)/i.exec(before)?.[0]);

    // "84 x 36 x 32 in" puts the unit on the last number only. Labels alone aren't enough to trust a bare number.
    const stated = parsed.find((item) => item.unit)?.unit ?? headerUnit;
    const labels = parsed.map((item) => item.label);
    const labelled = labels.every(Boolean);
    if (!stated && !labelled) {
      continue;
    }
    if (labels.some(Boolean) && !labelled) {
      continue;
    } // Half-labelled lists are too easy to misread.
    const cm = parsed.map((item) => toCm(item.value, item.unit ?? stated ?? fallback));

    if (labelled) {
      const sizeOf = (label: Label) => (labels.includes(label) ? cm[labels.indexOf(label)]! : null);
      const { width, depth } = orient(sizeOf("w"), sizeOf("d"), sizeOf("l"), shape);
      const round = sizeOf("round");
      const height = sizeOf("h");
      if ((width ?? round) !== null) {
        into.width.add((width ?? round)!);
      }
      if ((depth ?? round) !== null) {
        into.depth.add((depth ?? round)!);
      }
      if (height !== null) {
        into.height.add(height);
      }
      continue;
    }
    // Bare numbers are a footprint and then a height. Three come in width, depth, height order. With two, which side
    // is the front is anyone's guess, so the longer one is the width, or the depth of something you lie on.
    const [a, b, height] = cm as [number, number, number?];
    if (shape.lengthwise) {
      into.width.add(Math.min(a, b));
      into.depth.add(Math.max(a, b));
    } else {
      into.width.add(height === undefined ? Math.max(a, b) : a);
      into.depth.add(height === undefined ? Math.min(a, b) : b);
    }
    if (height !== undefined) {
      into.height.add(height);
    }
  }
}

const SINGLE = new RegExp(
  String.raw`(?<![\w])(?<before>(?:[a-z]+[ -]){0,2})(?<word>width|depth|height|length|diameter)\s*(?:\(\s*(?<header>inch(?:es)?|in|cm|mm)\.?\s*\))?\s*[:=-]?\s*(?<num>${NUM})${NOT_CSS}\s*(?<unit>${UNIT})?`,
  "gi",
);

/** `70" wide, 17" deep and 20" tall`, or an option called `60" Width`. The unit has to be there. */
const REVERSED = new RegExp(
  String.raw`(?<![\w./])(?<num>${NUM})\s*(?<unit>${UNIT})\s*(?<word>wide|width|deep|depth|tall|high|height|long|length)\b(?!\s*[:=(]|\s*-?\s*\d)`,
  "gi",
);

/** Words that, in front of "height" or "depth", mean a part or a special case rather than the piece itself. */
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

/** Reads labelled lines such as "Overall Depth: 41"" and leaves out the ones about a seat, an arm or a drawer. */
function readLabelled(text: string, fallback: Unit, shape: Shape): Dimensions {
  const found = { ...seriesFor(shape), length: new Series(), diameter: new Series() };
  const backHeight = new Series();

  for (const hit of text.matchAll(REVERSED)) {
    const { num, unit, word } = hit.groups as { num: string; unit: string; word: string };
    const value = toNumber(num);
    const before = text.slice(Math.max(0, hit.index - 40), hit.index);
    if (value === null || NOT_THE_WHOLE.test(before) || /\b(?:to|than|from|least|x)\s*$/i.test(before)) {
      continue;
    }
    const label = labelOf(word);
    found[label === "w" ? "width" : label === "d" ? "depth" : label === "h" ? "height" : "length"].add(
      toCm(value, unitName(unit)!),
    );
  }

  for (const hit of text.matchAll(SINGLE)) {
    const { before, word, header, num, unit } = hit.groups as {
      before: string;
      word: string;
      header?: string;
      num: string;
      unit?: string;
    };
    const value = toNumber(num);
    if (value === null) {
      continue;
    }
    // "Length: 64", 78" or 88"" lists sizes to choose from, which is not one size.
    const end = hit.index + hit[0].length;
    if (/^\s*(?:or|to|\/|,|–|-)\s*\d/i.test(text.slice(end, end + 20))) {
      continue;
    }

    const words = before.toLowerCase().split(/[ -]+/).filter(Boolean);
    const cm = toCm(value, unitName(unit) ?? unitName(header) ?? fallback);
    const key = word.toLowerCase() as keyof typeof found;
    // Back height is how tall a sofa stands, so it is the answer when nothing better is given.
    if (key === "height" && words.at(-1) === "back" && words.every((w) => w === "back" || !PART_WORDS.has(w))) {
      backHeight.add(cm);
    } else if (!words.some((w) => PART_WORDS.has(w))) {
      found[key].add(cm);
    }
  }

  const round = found.diameter.agreed();
  const { width, depth } = orient(found.width.agreed(), found.depth.agreed(), found.length.agreed(), shape);
  return { widthCm: width ?? round, depthCm: depth ?? round, heightCm: found.height.agreed() ?? backHeight.agreed() };
}

/** Reads a product's overall size from text. `fallback` is the unit to assume when a number has none. */
export function parseDimensions(rawText: string, fallback: DefaultUnit = "in", shape: Shape = {}): Dimensions | null {
  const text = clean(rawText);
  const together = seriesFor(shape);
  readExpressions(text, together, shape, fallback);
  const labelled = readLabelled(text, fallback, shape);

  // Full sizes that disagree mean there is no one answer. A loose line elsewhere, such as "Chaise length", can't settle it.
  const pick = (key: Key, single: number | null) => (together[key].silent ? single : together[key].agreed());
  const result: Dimensions = {
    widthCm: pick("width", labelled.widthCm),
    depthCm: pick("depth", labelled.depthCm),
    heightCm: pick("height", labelled.heightCm),
  };
  return result.widthCm === null && result.depthCm === null && result.heightCm === null ? null : result;
}

const MEASURE = new RegExp(String.raw`(?<![\w./])(${NUM})\s*(${UNIT})`, "gi");

/** Words that say an option's number is about one part of it, or isn't its width at all. */
const NOT_A_WIDTH =
  /\b(armless|arms?|seat|legs?|high|height|tall|deep|depth|thick|pile|drop|drawers?|round|diameter)\b/i;

/** The one length in an option's name, such as the 88 in `Sofa 88"`. Null when there is none, or more than one. */
export function loneMeasure(rawText: string): number | null {
  if (NOT_A_WIDTH.test(rawText)) {
    return null;
  }
  const hits = [...clean(rawText).matchAll(MEASURE)];
  const value = hits.length === 1 ? toNumber(hits[0]![1]!) : null;
  if (value === null) {
    return null;
  }
  const cm = toCm(value, unitName(hits[0]![2])!);
  return plausible(cm) ? cm : null;
}

const UNIT_CODES: Record<string, Unit> = {
  INH: "in",
  CMT: "cm",
  MMT: "mm",
  MTR: "m",
  FOT: "ft",
  in: "in",
  inch: "in",
  inches: "in",
  cm: "cm",
  mm: "mm",
  m: "m",
  ft: "ft",
};

/** Reads a schema.org size: `{ value: 84, unitCode: "INH" }`, `"84 in"` or a bare number. */
export function readQuantity(raw: unknown, fallback: DefaultUnit = "in", min?: number): number | null {
  let value: number | null = null;
  let unit: Unit | null = null;
  if (typeof raw === "number") {
    value = raw;
  } else if (typeof raw === "string") {
    const hit = new RegExp(`^\\s*(${NUM})\\s*(${UNIT})?\\s*$`, "i").exec(clean(raw));
    if (!hit) {
      return null;
    }
    value = toNumber(hit[1]!);
    unit = unitName(hit[2]);
  } else if (raw && typeof raw === "object") {
    const node = raw as Record<string, unknown>;
    const inner = node.value ?? node.maxValue ?? node.minValue;
    value = typeof inner === "number" ? inner : typeof inner === "string" ? toNumber(inner) : null;
    const code = node.unitCode ?? node.unitText;
    unit = typeof code === "string" ? (UNIT_CODES[code] ?? UNIT_CODES[code.toLowerCase()] ?? null) : null;
    if (typeof inner === "string" && !unit) {
      return readQuantity(inner, fallback, min);
    }
  }
  if (value === null || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  const cm = toCm(value, unit ?? fallback);
  return plausible(cm, min) ? cm : null;
}

import { noDimensions, type Dimensions } from "./types.ts";

/**
 * Pulls a product's size out of free text such as `84"W x 36"D x 32"H`, `Overall width: 84 in` or
 * `Dimensions: 213 x 91 x 81 cm`. Sizes come back in centimetres.
 *
 * It would rather say nothing than guess. When a page lists several sizes that disagree (a sofa that
 * comes in three lengths) or labels a number as the seat, the arm or the box, that number is left out.
 */

const CM_PER = { in: 2.54, ft: 30.48, cm: 1, mm: 0.1, m: 100 } as const;
type Unit = keyof typeof CM_PER;
export type DefaultUnit = "in" | "cm";

/** Anything outside this isn't a piece of furniture: it is a typo, a weight or a ceiling height. */
const MIN_CM = 10;
const MAX_CM = 700;
/** Two mentions closer than this count as the same size. */
const AGREE_CM = 1;

const FRACTIONS: Record<string, string> = { "½": " 1/2", "¼": " 1/4", "¾": " 3/4", "⅓": " 1/3", "⅔": " 2/3", "⅛": " 1/8", "⅜": " 3/8", "⅝": " 5/8", "⅞": " 7/8" };

function clean(text: string): string {
  return text
    .replace(/[½¼¾⅓⅔⅛⅜⅝⅞]/g, (f) => FRACTIONS[f]!)
    .replace(/[   ]/g, " ")
    .replace(/[′‘’]/g, "'")
    .replace(/''|[″“”]/g, '"')
    .replace(/[×✕]/g, " x ");
}

const NUM = String.raw`\d{1,4}(?:\.\d+)?(?:[ -]\d{1,2}/\d{1,2})?|\d{1,2}/\d{1,2}`;
const UNIT = String.raw`"|'|in(?:ch(?:es)?)?\b|ft\b|feet\b|foot\b|cm\b|mm\b|(?:centi|milli)?met(?:er|re)s?\b`;
const LABEL = String.raw`width|wide|depth|deep|height|high|tall|length|long|diameter|diam|dia|w|d|h|l`;

/** One number with an optional unit and an optional label on either side: `84"W`, `W 84"`, `84 in`. */
const ITEM = String.raw`(?:(?<pre>${LABEL})\b\.?\s*[:=]?\s*)?(?<num>${NUM})\s*(?<unit>${UNIT})?\s*(?:(?<post>${LABEL})\b)?`;
const ITEM_PLAIN = ITEM.replace(/\(\?<\w+>/g, "(?:");
const EXPRESSION = new RegExp(String.raw`(?<![\w.])${ITEM_PLAIN}(?:\s*x\s*${ITEM_PLAIN}){1,2}(?![\w])`, "gi");
const ITEM_ONLY = new RegExp(`^${ITEM}$`, "i");

/** Words that turn a size into the size of a part, a package or a mattress rather than the whole piece. */
const NOT_THE_WHOLE = /\b(seat|arm|armrest|leg|legs|cushion|pillow|box|package|packaging|carton|shipping|mattress|interior|inside|inner|clearance|opening|drawer|shelf|door|between|weight)\b[^\n]*$/i;

type Key = "width" | "depth" | "height";

function toNumber(raw: string): number | null {
  const parts = raw.trim().match(/^(\d+(?:\.\d+)?)?(?:[ -](\d+)\/(\d+)|^(\d+)\/(\d+))?$/);
  if (!parts) return null;
  const whole = parts[1] ? parseFloat(parts[1]) : 0;
  const fraction = parts[2] ? Number(parts[2]) / Number(parts[3]) : parts[4] ? Number(parts[4]) / Number(parts[5]) : 0;
  const value = whole + (Number.isFinite(fraction) ? fraction : 0);
  return value > 0 ? value : null;
}

function unitName(raw: string | undefined): Unit | null {
  if (!raw) return null;
  const unit = raw.toLowerCase();
  if (unit === '"' || unit.startsWith("in")) return "in";
  if (unit === "'" || unit.startsWith("f")) return "ft";
  if (unit === "cm" || unit.startsWith("centi")) return "cm";
  if (unit === "mm" || unit.startsWith("milli")) return "mm";
  return unit.startsWith("met") ? "m" : null;
}

const toCm = (value: number, unit: Unit) => Math.round(value * CM_PER[unit] * 10) / 10;
const plausible = (cm: number) => cm >= MIN_CM && cm <= MAX_CM;

type Label = "w" | "d" | "h" | "l" | "round";

function labelOf(word: string | undefined): Label | null {
  if (!word) return null;
  const first = word.toLowerCase();
  if (first.startsWith("dia")) return "round";
  if (first === "w" || first === "wide" || first === "width") return "w";
  if (first === "d" || first === "deep" || first === "depth") return "d";
  if (first === "h" || first === "high" || first === "tall" || first === "height") return "h";
  return "l";
}

/** Every size a text mentions for one direction, so that conflicting mentions can be spotted. */
class Series {
  private seen: number[] = [];

  add(cm: number) {
    if (plausible(cm)) this.seen.push(cm);
  }

  /** The size all mentions agree on, or null when nothing was said or they disagree. */
  agreed(): number | null {
    const [first, ...rest] = this.seen;
    if (first === undefined) return null;
    return rest.every((cm) => Math.abs(cm - first) <= AGREE_CM) ? first : null;
  }
}

class Mentions {
  width = new Series();
  depth = new Series();
  height = new Series();

  add(key: Key, cm: number) {
    this[key].add(cm);
  }

  agreed(key: Key): number | null {
    return this[key].agreed();
  }
}

/** Reads `84"W x 36"D x 32"H` and its relatives. Returns one entry per expression found. */
function readExpressions(text: string, fallback: Unit, into: Mentions) {
  for (const hit of text.matchAll(EXPRESSION)) {
    const before = text.slice(Math.max(0, hit.index - 40), hit.index);
    if (NOT_THE_WHOLE.test(before)) continue;

    const items = hit[0]
      .split(/\s*x\s*/i)
      .map((piece) => ITEM_ONLY.exec(piece.trim()))
      .map((m) => (m?.groups ? { value: toNumber(m.groups.num!), unit: unitName(m.groups.unit), label: labelOf(m.groups.pre ?? m.groups.post) } : null));
    if (items.some((item) => !item || item.value === null)) continue;
    const parsed = items as { value: number; unit: Unit | null; label: Label | null }[];

    // "84 x 36 x 32 in" puts the unit on the last number only. Labels alone aren't enough to trust a bare number.
    const stated = parsed.find((item) => item.unit)?.unit ?? null;
    const labelled = parsed.every((item) => item.label);
    if (!stated && !labelled) continue;
    const cm = parsed.map((item) => toCm(item.value, item.unit ?? stated ?? fallback));

    const labels = parsed.map((item) => item.label);
    if (labels.some(Boolean) && !labelled) continue; // Half-labelled lists are too easy to misread.

    if (labelled) {
      // With a length present, "W" is the depth: 84"L x 36"W x 32"H.
      const hasLength = labels.includes("l");
      parsed.forEach((item, i) => {
        const size = cm[i]!;
        if (item.label === "round") (into.add("width", size), into.add("depth", size));
        else if (item.label === "w") into.add(hasLength ? "depth" : "width", size);
        else if (item.label === "l") into.add("width", size);
        else if (item.label === "d") into.add("depth", size);
        else if (item.label === "h") into.add("height", size);
      });
    } else if (parsed.length === 3) {
      into.add("width", cm[0]!);
      into.add("depth", cm[1]!);
      into.add("height", cm[2]!);
    } else {
      // Two bare numbers are a footprint. Which is the front is anyone's guess, so call the longer one the width.
      const [a, b] = cm as [number, number];
      into.add("width", Math.max(a, b));
      into.add("depth", Math.min(a, b));
    }
  }
}

const SINGLE = new RegExp(
  String.raw`(?<![\w])(?<before>(?:[a-z]+[ -]){0,2})(?<word>width|depth|height|length|diameter)\s*(?:\(\s*(?:in|inch(?:es)?|cm)\s*\))?\s*[:=-]?\s*(?<num>${NUM})\s*(?<unit>${UNIT})?`,
  "gi",
);

/** Words that, in front of "height" or "depth", mean a part or a special case rather than the piece itself. */
const PART_WORDS = new Set([
  "seat", "arm", "armrest", "leg", "legs", "cushion", "pillow", "box", "package", "packaging", "carton", "shipping", "mattress",
  "interior", "inside", "inner", "clearance", "opening", "drawer", "shelf", "door", "between", "weight", "floor", "to", "from",
  "min", "max", "minimum", "maximum", "adjustable", "extended", "extension", "folded", "unfolded", "leaf", "top", "tabletop",
]);

/** Reads labelled lines such as "Overall Depth: 41"" and leaves out the ones about a seat, an arm or a drawer. */
function readLabelled(text: string, fallback: Unit): Dimensions {
  const found = { width: new Series(), length: new Series(), depth: new Series(), height: new Series(), diameter: new Series() };
  const backHeight = new Series();

  for (const hit of text.matchAll(SINGLE)) {
    const { before, word, num, unit } = hit.groups as { before: string; word: string; num: string; unit?: string };
    const value = toNumber(num);
    if (value === null) continue;
    // "Length: 64", 78" or 88"" lists sizes to choose from, which is not one size.
    const end = hit.index + hit[0].length;
    if (/^\s*(?:or|to|\/|,|–|-)\s*\d/i.test(text.slice(end, end + 20))) continue;

    const words = before.toLowerCase().split(/[ -]+/).filter(Boolean);
    const cm = toCm(value, unitName(unit) ?? fallback);
    const key = word.toLowerCase() as keyof typeof found;
    // Back height is how tall a sofa stands, so it is the answer when nothing better is given.
    if (key === "height" && words.at(-1) === "back" && words.every((w) => w === "back" || !PART_WORDS.has(w))) backHeight.add(cm);
    else if (!words.some((w) => PART_WORDS.has(w))) found[key].add(cm);
  }

  const width = found.width.agreed();
  const length = found.length.agreed();
  const round = found.diameter.agreed();
  const depth = found.depth.agreed();
  return {
    // A bed lists both: its width is the narrow side and its length runs front to back.
    widthCm: width ?? length ?? round,
    depthCm: depth ?? (width !== null ? length : null) ?? round,
    heightCm: found.height.agreed() ?? backHeight.agreed(),
  };
}

/** Reads a product's overall size from text. `fallback` is the unit to assume when a number has none. */
export function parseDimensions(rawText: string, fallback: DefaultUnit = "in"): Dimensions | null {
  const text = clean(rawText);
  const together = new Mentions();
  readExpressions(text, fallback, together);
  const labelled = readLabelled(text, fallback);

  const result: Dimensions = {
    widthCm: together.agreed("width") ?? labelled.widthCm,
    depthCm: together.agreed("depth") ?? labelled.depthCm,
    heightCm: together.agreed("height") ?? labelled.heightCm,
  };
  return result.widthCm === null && result.depthCm === null && result.heightCm === null ? null : result;
}

const UNIT_CODES: Record<string, Unit> = { INH: "in", CMT: "cm", MMT: "mm", MTR: "m", FOT: "ft", in: "in", inch: "in", inches: "in", cm: "cm", mm: "mm", m: "m", ft: "ft" };

/** Reads a schema.org size: `{ value: 84, unitCode: "INH" }`, `"84 in"` or a bare number. */
export function readQuantity(raw: unknown, fallback: DefaultUnit = "in"): number | null {
  let value: number | null = null;
  let unit: Unit | null = null;
  if (typeof raw === "number") value = raw;
  else if (typeof raw === "string") {
    const hit = new RegExp(`^\\s*(${NUM})\\s*(${UNIT})?\\s*$`, "i").exec(clean(raw));
    if (!hit) return null;
    value = toNumber(hit[1]!);
    unit = unitName(hit[2]);
  } else if (raw && typeof raw === "object") {
    const node = raw as Record<string, unknown>;
    const inner = node.value ?? node.maxValue ?? node.minValue;
    value = typeof inner === "number" ? inner : typeof inner === "string" ? toNumber(inner) : null;
    const code = node.unitCode ?? node.unitText;
    unit = typeof code === "string" ? (UNIT_CODES[code] ?? UNIT_CODES[code.toLowerCase()] ?? null) : null;
    if (typeof inner === "string" && !unit) return readQuantity(inner, fallback);
  }
  if (value === null || !Number.isFinite(value) || value <= 0) return null;
  const cm = toCm(value, unit ?? fallback);
  return plausible(cm) ? cm : null;
}

export type Unit = "in" | "ft" | "cm" | "mm" | "m";
export type DefaultUnit = "in" | "cm";
export type Measured = { value: number | null; unit: Unit | null };

const CM_PER: Readonly<Record<Unit, number>> = { in: 2.54, ft: 30.48, cm: 1, mm: 0.1, m: 100 };
const MIN_CM = 10;
const MAX_CM = 700;
const INCHES_PER_FOOT = 12;

const FRACTIONS = new Map([
  ["½", " 1/2"],
  ["¼", " 1/4"],
  ["¾", " 3/4"],
  ["⅓", " 1/3"],
  ["⅔", " 2/3"],
  ["⅛", " 1/8"],
  ["⅜", " 3/8"],
  ["⅝", " 5/8"],
  ["⅞", " 7/8"],
]);

const FEET_AND_INCHES =
  /(?<![\d.])(?<feet>\d{1,2})\s*(?:'|ft\b\.?|feet\b|foot\b)\s*-?\s*(?<inches>\d{1,2}(?:\.\d+)?(?:[ -]\d{1,2}\/\d{1,2})?)\s*(?:"|in(?:ch(?:es)?)?\b)/giu;
const NUMBER_PARTS = /^(?<whole>\d+(?:\.\d+)?)?(?:(?:^|[ -])(?<top>\d+)\/(?<bottom>\d+))?$/u;

export function straighten(text: string): string {
  return text
    .replaceAll(/[½¼¾⅓⅔⅛⅜⅝⅞]/gu, (fraction) => FRACTIONS.get(fraction) ?? fraction)
    .replaceAll(/[   ]/gu, " ")
    .replaceAll(/[′‘’]/gu, "'")
    .replaceAll(/''|[″“”]/gu, '"')
    .replaceAll(/[×✕]/gu, " x ")
    .replaceAll(FEET_AND_INCHES, (_, feet: string, inches: string) => {
      const total = Number(feet) * INCHES_PER_FOOT + (toNumber(inches) ?? 0);
      return `${Math.round(total * 100) / 100}"`;
    });
}

export function toNumber(raw: string): number | null {
  const parts = NUMBER_PARTS.exec(raw.trim())?.groups;
  if (!parts) {
    return null;
  }
  const { whole = "0", top = "0", bottom = "1" } = parts;
  const fraction = Number(top) / Number(bottom);
  const value = Number(whole) + (Number.isFinite(fraction) ? fraction : 0);
  return value > 0 ? value : null;
}

const UNIT_STARTS: readonly (readonly [string, Unit])[] = [
  ['"', "in"],
  ["in", "in"],
  ["'", "ft"],
  ["f", "ft"],
  ["cm", "cm"],
  ["centi", "cm"],
  ["mm", "mm"],
  ["milli", "mm"],
  ["met", "m"],
];

export function unitNamed(raw: string | undefined): Unit | null {
  const name = (raw ?? "").toLowerCase();
  return UNIT_STARTS.find(([start]) => name.startsWith(start))?.[1] ?? null;
}

export function toCm(value: number, unit: Unit): number {
  return Math.round(value * CM_PER[unit] * 10) / 10;
}

export function isPlausible(cm: number, min = MIN_CM): boolean {
  return cm >= min && cm <= MAX_CM;
}

export function readMeasured(groups: Readonly<Record<string, string>> | undefined): Measured {
  return { value: toNumber(groups?.number ?? ""), unit: unitNamed(groups?.unit) };
}

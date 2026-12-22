import { NUMBER, UNIT } from "./grammar.ts";
import { isPlausible, readMeasured, straighten, toCm } from "./measure.ts";

const MEASURE = new RegExp(String.raw`(?<![\w./])(?<number>${NUMBER})\s*(?<unit>${UNIT})`, "giu");
const NOT_A_WIDTH =
  /\b(?:armless|arms?|seat|legs?|high|height|tall|deep|depth|thick|pile|drop|drawers?|round|diameter)\b/iu;

export function loneMeasure(rawText: string): number | null {
  if (NOT_A_WIDTH.test(rawText)) {
    return null;
  }
  const [only, ...others] = straighten(rawText).matchAll(MEASURE);
  const { value, unit } = readMeasured(only?.groups);
  if (others.length > 0 || value === null || !unit) {
    return null;
  }
  const cm = toCm(value, unit);
  return isPlausible(cm) ? cm : null;
}

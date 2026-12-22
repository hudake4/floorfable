import { isNode } from "../json-ld.ts";
import type { JsonNode } from "../json-ld.ts";
import { NUMBER, UNIT } from "./grammar.ts";
import { isPlausible, readMeasured, straighten, toCm } from "./measure.ts";
import type { DefaultUnit, Measured, Unit } from "./measure.ts";

const UNIT_CODES = new Map<string, Unit>([
  ["INH", "in"],
  ["CMT", "cm"],
  ["MMT", "mm"],
  ["MTR", "m"],
  ["FOT", "ft"],
  ["in", "in"],
  ["inch", "in"],
  ["inches", "in"],
  ["cm", "cm"],
  ["mm", "mm"],
  ["m", "m"],
  ["ft", "ft"],
]);
const QUANTITY = new RegExp(String.raw`^\s*(?<number>${NUMBER})\s*(?<unit>${UNIT})?\s*$`, "iu");

export function readQuantity(raw: unknown, fallback: DefaultUnit = "in", min?: number): number | null {
  const { value, unit } = readMeasure(raw);
  if (value === null || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  const cm = toCm(value, unit ?? fallback);
  return isPlausible(cm, min) ? cm : null;
}

function readMeasure(raw: unknown): Measured {
  if (typeof raw === "number") {
    return { value: raw, unit: null };
  }
  if (typeof raw === "string") {
    return readMeasured(QUANTITY.exec(straighten(raw))?.groups);
  }
  return isNode(raw) ? readNode(raw) : { value: null, unit: null };
}

function readNode(node: JsonNode): Measured {
  const inner = node.value ?? node.maxValue ?? node.minValue;
  if (typeof inner !== "number" && typeof inner !== "string") {
    return { value: null, unit: null };
  }
  const code = node.unitCode ?? node.unitText;
  const unit = typeof code === "string" ? (UNIT_CODES.get(code) ?? UNIT_CODES.get(code.toLowerCase()) ?? null) : null;
  const measure = readMeasure(inner);
  return { value: measure.value, unit: unit ?? measure.unit };
}

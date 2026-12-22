import { itemAt } from "../item-at.ts";
import { isAboutAPart, labelNamed, NOT_CSS, NUMBER, textBefore, UNIT } from "./grammar.ts";
import type { Label } from "./grammar.ts";
import { toCm, toNumber, unitNamed } from "./measure.ts";
import type { Unit } from "./measure.ts";
import { mentionsFor, orient } from "./shape.ts";
import type { Mentions, Shape, Side } from "./shape.ts";

type Part = { value: number; unit: Unit | null; label: Label | null };
type LabelledSize = { label: Label; cm: number };

const LABEL = String.raw`width|wide|depth|deep|height|high|tall|length|long|diameter|diam|dia|w|d|h|l`;
const PART = String.raw`(?:(?<before>${LABEL})\b\.?\s*[:=]?\s*)?(?<number>${NUMBER})${NOT_CSS}\s*(?<unit>${UNIT})?\s*(?:(?<after>${LABEL})\b)?`;
const UNNAMED_PART = PART.replaceAll(/\(\?<\w+>/gu, "(?:");
const EXPRESSION = new RegExp(String.raw`(?<![\w.])${UNNAMED_PART}(?:\s*x\s*${UNNAMED_PART}){1,2}(?![\w%])`, "giu");
const ONE_PART = new RegExp(`^${PART}$`, "iu");
const AXIS = "width|depth|height|length|w|d|h|l";
const ORDER_HEADER = new RegExp(
  String.raw`\b(?<first>${AXIS})\s*x\s*(?<second>${AXIS})(?:\s*x\s*(?<third>${AXIS}))?\b[^\d\n]{0,12}$`,
  "iu",
);
const UNIT_HEADER = /\b(?:inch(?:es)?|in|cm|mm)\b(?=[^()\n]{0,3}\)\s*:?\s*$)/iu;

export function readExpressions(text: string, shape: Shape): Record<Side, Mentions> {
  const mentions = mentionsFor(shape);
  for (const { 0: expression, index } of text.matchAll(EXPRESSION)) {
    const before = textBefore(text, index);
    if (!isAboutAPart(before)) {
      addSizes(mentions, readSizes(expression, before, shape));
    }
  }
  return mentions;
}

function addSizes(mentions: Record<Side, Mentions>, sizes: Record<Side, number | null> | null): void {
  if (sizes) {
    mentions.width.add(sizes.width);
    mentions.depth.add(sizes.depth);
    mentions.height.add(sizes.height);
  }
}

function readSizes(expression: string, before: string, shape: Shape): Record<Side, number | null> | null {
  const parts = labelByHeader(readParts(expression), before);
  const unit = parts.find((part) => part.unit)?.unit ?? unitNamed(UNIT_HEADER.exec(before)?.[0]);
  const labelled = parts.flatMap(({ value, unit: own, label }): LabelledSize[] =>
    label ? [{ label, cm: toCm(value, own ?? unit ?? "in") }] : [],
  );
  if (parts.length === 0) {
    return null;
  }
  if (labelled.length === parts.length) {
    return fromLabels(labelled, shape);
  }
  if (labelled.length > 0 || !unit) {
    return null;
  }
  return fromOrder(
    parts.map(({ value, unit: own }) => toCm(value, own ?? unit)),
    shape,
  );
}

function readParts(expression: string): Part[] {
  const pieces = expression.split(/\s*x\s*/iu);
  const parts = pieces.flatMap((piece): Part[] => {
    const groups = ONE_PART.exec(piece.trim())?.groups;
    const value = toNumber(groups?.number ?? "");
    return value === null
      ? []
      : [{ value, unit: unitNamed(groups?.unit), label: labelNamed(groups?.before ?? groups?.after) }];
  });
  return parts.length === pieces.length ? parts : [];
}

function labelByHeader(parts: Part[], before: string): Part[] {
  const groups = ORDER_HEADER.exec(before)?.groups ?? {};
  const order = [groups.first, groups.second, groups.third].filter((word) => word !== undefined);
  if (order.length !== parts.length || parts.some(({ label }) => label)) {
    return parts;
  }
  return parts.map((part, index) => ({ ...part, label: labelNamed(order[index]) }));
}

function fromLabels(sizes: readonly LabelledSize[], shape: Shape): Record<Side, number | null> {
  const sizeOf = (wanted: Label): number | null => sizes.find(({ label }) => label === wanted)?.cm ?? null;
  const { width, depth } = orient({ width: sizeOf("w"), depth: sizeOf("d"), length: sizeOf("l") }, shape);
  const round = sizeOf("round");
  return { width: width ?? round, depth: depth ?? round, height: sizeOf("h") };
}

function fromOrder(sizes: readonly number[], { lengthwise = false }: Shape): Record<Side, number | null> {
  const [first, second] = [itemAt(sizes, 0), itemAt(sizes, 1)];
  const height = sizes[2] ?? null;
  const [shorter, longer] = [Math.min(first, second), Math.max(first, second)];
  if (lengthwise) {
    return { width: shorter, depth: longer, height };
  }
  return height === null ? { width: longer, depth: shorter, height } : { width: first, depth: second, height };
}

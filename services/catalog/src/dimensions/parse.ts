import { hasAnyDimension } from "../size.ts";
import type { Dimensions } from "../size.ts";
import { readExpressions } from "./expressions.ts";
import { readLabelledLines } from "./labelled-lines.ts";
import { straighten } from "./measure.ts";
import type { DefaultUnit } from "./measure.ts";
import type { Mentions, Shape } from "./shape.ts";

export const PARSER_VERSION = 2;

export function parseDimensions(rawText: string, fallback: DefaultUnit = "in", shape: Shape = {}): Dimensions | null {
  const text = straighten(rawText);
  const together = readExpressions(text, shape);
  const labelled = readLabelledLines(text, fallback, shape);
  const size = {
    widthCm: settle(together.width, labelled.widthCm),
    depthCm: settle(together.depth, labelled.depthCm),
    heightCm: settle(together.height, labelled.heightCm),
  };
  return hasAnyDimension(size) ? size : null;
}

function settle(together: Mentions, labelled: number | null): number | null {
  return together.isEmpty ? labelled : together.agreed();
}

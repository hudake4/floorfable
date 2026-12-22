import type { DefaultUnit } from "../dimensions/measure.ts";
import { readQuantity } from "../dimensions/quantity.ts";
import type { Shape } from "../dimensions/shape.ts";
import type { JsonNode } from "../json-ld.ts";
import { hasAnyDimension } from "../size.ts";
import type { Dimensions } from "../size.ts";
import { nodesOf, textIn } from "./page-nodes.ts";

export type Reading = { unit: DefaultUnit; shape: Shape };

export function dimensionsOf(node: JsonNode, { unit, shape }: Reading): Dimensions | null {
  const sideNamed = (label: string, min?: number): number | null =>
    firstSize([node[label], ...propertiesNamed(node, label)], unit, min);
  const width = sideNamed("width");
  const depth = sideNamed("depth", shape.minDepthCm);
  const heightCm = sideNamed("height", shape.minHeightCm);
  const length = sideNamed("length");
  const size =
    shape.lengthwise === true
      ? { widthCm: width, depthCm: length ?? depth, heightCm }
      : { widthCm: width ?? length, depthCm: depth ?? (width === null ? null : length), heightCm };
  return hasAnyDimension(size) ? size : null;
}

function firstSize(values: readonly unknown[], unit: DefaultUnit, min?: number): number | null {
  for (const value of values) {
    const cm = readQuantity(value, unit, min);
    if (cm !== null) {
      return cm;
    }
  }
  return null;
}

function propertiesNamed(node: JsonNode, label: string): unknown[] {
  return nodesOf(node.additionalProperty)
    .filter(
      ({ name }) =>
        textIn(name)
          ?.toLowerCase()
          .replace(/^overall /u, "") === label,
    )
    .map(({ value }) => value);
}

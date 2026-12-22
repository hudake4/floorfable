import { hasText } from "../has-text.ts";
import { placeable } from "./placeable.ts";
import type { ProductRow, VariantRow } from "./rows.ts";

export type StagingReason =
  | "missing-image"
  | "missing-description"
  | "missing-category"
  | "missing-options"
  | "missing-width"
  | "missing-depth"
  | "missing-height";

export function stagingReasons(
  { description, category }: Pick<ProductRow, "description" | "category">,
  variants: readonly VariantRow[],
  images: number,
): StagingReason[] {
  return [
    ...reasonIf(images === 0, "missing-image"),
    ...reasonIf(!hasText(description?.trim()), "missing-description"),
    ...reasonIf(!hasText(category), "missing-category"),
    ...missingFromOptions(variants),
  ];
}

function missingFromOptions(variants: readonly VariantRow[]): StagingReason[] {
  const [closest] = variants.toSorted((one, other) => gapsIn(one) - gapsIn(other));
  if (!closest) {
    return ["missing-options"];
  }
  return placeable(closest)
    ? []
    : [
        ...reasonIf(closest.width_cm === null, "missing-width"),
        ...reasonIf(closest.depth_cm === null, "missing-depth"),
        ...reasonIf(closest.height_cm === null, "missing-height"),
      ];
}

function gapsIn({ width_cm: width, depth_cm: depth, height_cm: height }: VariantRow): number {
  return [width, depth, height].filter((side) => side === null).length;
}

function reasonIf(applies: boolean, reason: StagingReason): StagingReason[] {
  return applies ? [reason] : [];
}

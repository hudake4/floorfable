import type { Dimensions } from "../size.ts";

export type WithHeight = { dimensions: Dimensions; heightNominal: boolean };

export function withNominalHeight(
  dimensions: Dimensions,
  category: string | null,
  rugHeightCm: number | null,
): WithHeight {
  const isNominal =
    category === "rug" && rugHeightCm !== null && dimensions.heightCm === null && dimensions.widthCm !== null;
  return { dimensions: isNominal ? { ...dimensions, heightCm: rugHeightCm } : dimensions, heightNominal: isNominal };
}

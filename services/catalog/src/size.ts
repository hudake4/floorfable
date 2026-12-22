export type Dimensions = {
  widthCm: number | null;
  depthCm: number | null;
  heightCm: number | null;
};

export type DimensionSource = "structured" | "option" | "description" | "page";

type Sizes = readonly (Dimensions | null | undefined)[];

export function noDimensions(): Dimensions {
  return { widthCm: null, depthCm: null, heightCm: null };
}

export function hasAnyDimension({ widthCm, depthCm, heightCm }: Dimensions): boolean {
  return widthCm !== null || depthCm !== null || heightCm !== null;
}

export function isComplete({ widthCm, depthCm, heightCm }: Dimensions): boolean {
  return widthCm !== null && depthCm !== null && heightCm !== null;
}

export function mergeDimensions(...sizes: Sizes): Dimensions {
  return {
    widthCm: firstKnown(sizes, "widthCm"),
    depthCm: firstKnown(sizes, "depthCm"),
    heightCm: firstKnown(sizes, "heightCm"),
  };
}

function firstKnown(sizes: Sizes, side: keyof Dimensions): number | null {
  for (const size of sizes) {
    const length = size?.[side] ?? null;
    if (length !== null) {
      return length;
    }
  }
  return null;
}

import { isPlausible } from "./measure.ts";

export type Shape = {
  lengthwise?: boolean;
  minHeightCm?: number;
  minDepthCm?: number;
};

export type Side = "width" | "depth" | "height";

type Footprint = { width: number | null; depth: number | null };

const AGREE_CM = 1;

export class Mentions {
  private readonly seen: number[] = [];
  private readonly min: number | undefined;

  constructor(min?: number) {
    this.min = min;
  }

  get isEmpty(): boolean {
    return this.seen.length === 0;
  }

  add(cm: number | null): void {
    if (cm !== null && isPlausible(cm, this.min)) {
      this.seen.push(cm);
    }
  }

  agreed(): number | null {
    const [first = null, ...rest] = this.seen;
    return first !== null && rest.every((cm) => Math.abs(cm - first) <= AGREE_CM) ? first : null;
  }
}

export function mentionsFor({ minDepthCm, minHeightCm }: Shape): Record<Side, Mentions> {
  return { width: new Mentions(), depth: new Mentions(minDepthCm), height: new Mentions(minHeightCm) };
}

export function orient(
  { width, depth, length }: Footprint & { length: number | null },
  { lengthwise = false }: Shape,
): Footprint {
  if (length === null) {
    return { width, depth };
  }
  if (lengthwise) {
    return { width: width ?? depth, depth: length };
  }
  if (depth !== null) {
    return { width: width ?? length, depth };
  }
  return width === null
    ? { width: length, depth: null }
    : { width: Math.max(width, length), depth: Math.min(width, length) };
}

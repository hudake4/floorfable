import type { Pixel } from "./schema.ts";

type PixelSegment = { start: Pixel; end: Pixel };

export function pixelLength({ start, end }: PixelSegment): number {
  return Math.hypot(start.x - end.x, start.y - end.y);
}

export function hasFiniteEnds({ start, end }: PixelSegment): boolean {
  return isFinitePixel(start) && isFinitePixel(end);
}

export function isFinitePixel({ x, y }: Pixel): boolean {
  return Number.isFinite(x) && Number.isFinite(y);
}

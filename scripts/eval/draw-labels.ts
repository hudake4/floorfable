import type { Pixel, RawPlan } from "../../src/lib/plan/schema.ts";
import { drawLine, drawText, INK } from "./svg.ts";

export type PrintedUnits = { name: "ft" | "m"; pixelsPerUnit: number };
export type PixelBounds = { left: number; right: number; top: number; bottom: number };

export function boundsOfPixels(pixels: Pixel[]): PixelBounds {
  const across = pixels.map(({ x }) => x);
  const down = pixels.map(({ y }) => y);
  return { left: Math.min(...across), right: Math.max(...across), top: Math.min(...down), bottom: Math.max(...down) };
}

export function drawRoomLabel(
  { name, corners }: RawPlan["rooms"][number],
  units: PrintedUnits | null,
  zoom: number,
): string {
  const { left, right, top, bottom } = boundsOfPixels(corners);
  const width = right - left;
  const height = bottom - top;
  const x = left + width / 2;
  const y = top + height / 2;
  const size = Math.min(24 * zoom, (width / name.length) * 1.3);
  const title = drawText({ x, y: y - 4 * zoom }, name.toUpperCase(), { size });
  if (!units) {
    return title;
  }
  const measurements = `${printLength(width, units)} x ${printLength(height, units)}`;
  return title + drawText({ x, y: y + size * 0.9 }, measurements, { size: size * 0.8 });
}

export function drawOverallMeasurements(bounds: PixelBounds, units: PrintedUnits, zoom: number): string[] {
  const { left, right, top, bottom } = bounds;
  const gap = 70 * zoom;
  const size = 22 * zoom;
  const middle = { x: left - gap - 12 * zoom, y: (top + bottom) / 2 };
  return [
    ...drawDimensionLine({ x: left, y: top - gap }, { x: right, y: top - gap }, zoom),
    ...drawDimensionLine({ x: left - gap, y: top }, { x: left - gap, y: bottom }, zoom),
    drawText({ x: (left + right) / 2, y: top - gap - 12 * zoom }, printLength(right - left, units), { size }),
    drawText(middle, printLength(bottom - top, units), {
      size,
      extra: `transform="rotate(-90 ${middle.x} ${middle.y})"`,
    }),
  ];
}

function drawDimensionLine(start: Pixel, end: Pixel, zoom: number): string[] {
  return [drawLine(start, end, { stroke: INK, width: 1.5 * zoom }), drawTick(start, zoom), drawTick(end, zoom)];
}

function drawTick({ x, y }: Pixel, zoom: number): string {
  const reach = 8 * zoom;
  return drawLine({ x: x - reach, y: y + reach }, { x: x + reach, y: y - reach }, { stroke: INK, width: 2 * zoom });
}

function printLength(pixels: number, { name, pixelsPerUnit }: PrintedUnits): string {
  const length = pixels / pixelsPerUnit;
  if (name === "m") {
    return `${length.toFixed(2)} m`;
  }
  const inches = Math.round(length * 12);
  const rest = inches % 12;
  return `${Math.floor(inches / 12)}'${rest > 0 ? `-${rest}"` : ""}`;
}

import type { Pixel } from "../../src/lib/plan/schema.ts";

type LineStyle = { stroke: string; width: number; extra?: string };
type TextStyle = { size: number; extra?: string };

export const INK = "#111";
export const PAPER = "#fff";

export function drawLine(start: Pixel, end: Pixel, { stroke, width, extra = "" }: LineStyle): string {
  return `<line x1="${start.x}" y1="${start.y}" x2="${end.x}" y2="${end.y}" stroke="${stroke}" stroke-width="${width}" ${extra}/>`;
}

export function drawText({ x, y }: Pixel, value: string, { size, extra = "" }: TextStyle): string {
  return `<text x="${x}" y="${y}" font-size="${size}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" fill="${INK}" ${extra}>${value.replaceAll('"', "&quot;")}</text>`;
}

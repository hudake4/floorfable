import sharp from "sharp";

import type { RawPlan } from "../../src/lib/plan/schema.ts";
import { boundsOfPixels, drawOverallMeasurements, drawRoomLabel } from "./draw-labels.ts";
import type { PrintedUnits } from "./draw-labels.ts";
import { drawOpening } from "./draw-opening.ts";
import { drawLine, INK, PAPER } from "./svg.ts";

export type Box = [x: number, y: number, width: number, height: number];

export type Drawing = {
  plan: RawPlan;
  width: number;
  height: number;
  units: PrintedUnits | null;
  walls: "solid" | "hollow";
  furniture?: Box[];
  worn?: boolean;
};

export async function draw(drawing: Drawing): Promise<Buffer> {
  const clean = sharp(Buffer.from(toSvg(drawing))).flatten({ background: PAPER });
  if (drawing.worn !== true) {
    return clean.png({ palette: true }).toBuffer();
  }
  const shade = Buffer.from(unevenLight(drawing));
  return clean
    .composite([{ input: shade, blend: "multiply" }])
    .blur(0.8)
    .jpeg({ quality: 45 })
    .toBuffer();
}

function toSvg({ plan, width, height, units, walls, furniture = [] }: Drawing): string {
  const bounds = boundsOfPixels(plan.walls.flatMap(({ start, end }) => [start, end]));
  const zoom = Math.max(bounds.right - bounds.left, bounds.bottom - bounds.top) / 1200;
  const hasHollowWalls = walls === "hollow";
  const parts = [
    ...drawWalls(plan, INK, 0),
    ...(hasHollowWalls ? drawWalls(plan, PAPER, 4 * zoom) : []),
    ...furniture.map((box) => drawFurniture(box, zoom)),
    ...plan.openings.map((opening) => drawOpening(opening, plan.walls, { zoom, hasHollowWalls })),
    ...plan.rooms.map((room) => drawRoomLabel(room, units, zoom)),
    ...(units ? drawOverallMeasurements(bounds, units, zoom) : []),
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#fff"/>
${parts.join("\n")}</svg>`;
}

function drawWalls(plan: RawPlan, stroke: string, thinnerBy: number): string[] {
  return plan.walls.map(({ start, end, thickness }) =>
    drawLine(start, end, { stroke, width: thickness - thinnerBy, extra: 'stroke-linecap="square"' }),
  );
}

function drawFurniture([x, y, width, height]: Box, zoom: number): string {
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${6 * zoom}" fill="none" stroke="#777" stroke-width="${1.5 * zoom}"/>`;
}

function unevenLight({ width, height }: Drawing): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><linearGradient id="g" x2="1" y2="1">
<stop stop-color="#fffdf2"/><stop offset="1" stop-color="#b9b3a4"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`;
}

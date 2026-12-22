import type { OpeningKind, Pixel, RawPlan } from "../../src/lib/plan/schema.ts";
import { SAMPLE_IMAGE, samplePlan } from "../../src/lib/sample.ts";
import type { Box, Drawing } from "./draw.ts";
import { HOUSE, OFFICE, STUDIO } from "./layouts.ts";
import type { Layout, Line } from "./layouts.ts";

type Placement = {
  pixelsPerUnit: number;
  margin: number;
  metersPerUnit: number;
  outerThickness: number;
  innerThickness: number;
};

type PlacedDrawing = Pick<Drawing, "plan" | "width" | "height">;

const METERS_PER_FOOT = 0.3048;
const HOUSE_FURNITURE_IN_FEET: Box[] = [
  [2, 1.5, 5, 6.5],
  [23, 1.5, 6, 6.5],
  [40, 1.5, 6.5, 6.5],
  [1.5, 24, 3, 8],
  [8, 26, 5, 3],
  [21, 28, 12, 1.6],
  [13, 1.2, 3, 5],
  [17, 1.5, 2, 2.5],
  [35, 21, 5, 2.2],
];

export const SAMPLE_DRAWING: Drawing = {
  plan: samplePlan,
  ...SAMPLE_IMAGE,
  units: { name: "ft", pixelsPerUnit: 30 },
  walls: "solid",
};

export const CASES = new Map<string, Drawing>([
  ["apartment", SAMPLE_DRAWING],
  ["house", { ...drawHouse(34, 170), walls: "hollow" }],
  ["photo", { ...drawHouse(15, 160), walls: "solid", worn: true }],
  [
    "studio",
    {
      ...place(STUDIO, {
        pixelsPerUnit: 120,
        margin: 120,
        metersPerUnit: 1,
        outerThickness: 0.2,
        innerThickness: 0.12,
      }),
      units: null,
      walls: "solid",
    },
  ],
  [
    "office",
    {
      ...place(OFFICE, {
        pixelsPerUnit: 90,
        margin: 170,
        metersPerUnit: 1,
        outerThickness: 0.25,
        innerThickness: 0.12,
      }),
      units: { name: "m", pixelsPerUnit: 90 },
      walls: "hollow",
    },
  ],
]);

function drawHouse(pixelsPerUnit: number, margin: number): Omit<Drawing, "walls"> {
  return {
    ...place(HOUSE, {
      pixelsPerUnit,
      margin,
      metersPerUnit: METERS_PER_FOOT,
      outerThickness: 0.6,
      innerThickness: 0.45,
    }),
    units: { name: "ft", pixelsPerUnit },
    furniture: HOUSE_FURNITURE_IN_FEET.map(([x, y, width, height]) => [
      margin + x * pixelsPerUnit,
      margin + y * pixelsPerUnit,
      width * pixelsPerUnit,
      height * pixelsPerUnit,
    ]),
  };
}

function place(layout: Layout, placement: Placement): PlacedDrawing {
  const { pixelsPerUnit, margin, metersPerUnit, outerThickness, innerThickness } = placement;
  const toPixel = (x: number, y: number): Pixel => ({ x: margin + x * pixelsPerUnit, y: margin + y * pixelsPerUnit });
  const toWalls = (lines: Line[], thickness: number, exterior: boolean): RawPlan["walls"] =>
    lines.map(([x1, y1, x2, y2]) => ({
      start: toPixel(x1, y1),
      end: toPixel(x2, y2),
      thickness: thickness * pixelsPerUnit,
      exterior,
    }));
  const toOpenings = (lines: Line[], kind: OpeningKind): RawPlan["openings"] =>
    lines.map(([x1, y1, x2, y2]) => ({ kind, start: toPixel(x1, y1), end: toPixel(x2, y2) }));

  const width = Math.max(...layout.outer.map(([x]) => x));
  const height = Math.max(...layout.outer.map(([, y]) => y));
  const plan: RawPlan = {
    problem: null,
    dimensions: [{ meters: width * metersPerUnit, start: toPixel(0, 0), end: toPixel(width, 0) }],
    estimated_width_meters: null,
    walls: [...toWalls(outlineOf(layout), outerThickness, true), ...toWalls(layout.inner, innerThickness, false)],
    openings: [
      ...toOpenings(layout.doors, "door"),
      ...toOpenings(layout.windows, "window"),
      ...toOpenings(layout.passages, "passage"),
    ],
    rooms: layout.rooms.map(([name, kind, ...outline]) => ({
      name,
      kind,
      corners: outline.map(([x, y]) => toPixel(x, y)),
    })),
    notes: [],
  };
  return {
    plan,
    width: Math.round(width * pixelsPerUnit + margin * 2),
    height: Math.round(height * pixelsPerUnit + margin * 2),
  };
}

function outlineOf({ outer }: Layout): Line[] {
  return outer.map((from, index) => [...from, ...(outer[(index + 1) % outer.length] ?? from)]);
}

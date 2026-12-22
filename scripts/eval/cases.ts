import type { Pixel, RawPlan, RoomKind } from "../../src/lib/plan/schema.ts";
import { SAMPLE_IMAGE, samplePlan } from "../../src/lib/sample.ts";
import type { Drawing } from "./draw.ts";

/** Floor plans whose true measurements are known, from easy to awkward. */

type Point = [x: number, y: number];
type Line = [x1: number, y1: number, x2: number, y2: number];
type Layout = {
  outer: Point[];
  inner: Line[];
  doors: Line[];
  windows: Line[];
  passages: Line[];
  rooms: [name: string, kind: RoomKind, ...outline: Point[]][];
};

const box = (x1: number, y1: number, x2: number, y2: number): Point[] => [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];

/** Places a layout on a page. `zoom` is pixels per foot or metre. */
function place(layout: Layout, zoom: number, margin: number, metersPerUnit: number, thick: [outer: number, inner: number]) {
  const px = (x: number, y: number): Pixel => ({ x: margin + x * zoom, y: margin + y * zoom });
  const ends = ([x1, y1, x2, y2]: Line) => ({ start: px(x1, y1), end: px(x2, y2) });
  const outer = layout.outer.map((p, i): Line => [...p, ...layout.outer[(i + 1) % layout.outer.length]!]);
  const width = Math.max(...layout.outer.map((p) => p[0]));
  const height = Math.max(...layout.outer.map((p) => p[1]));
  const plan: RawPlan = {
    problem: null,
    dimensions: [{ meters: width * metersPerUnit, start: px(0, 0), end: px(width, 0) }],
    estimated_width_meters: null,
    walls: [
      ...outer.map((l) => ({ ...ends(l), thickness: thick[0] * zoom, exterior: true })),
      ...layout.inner.map((l) => ({ ...ends(l), thickness: thick[1] * zoom, exterior: false })),
    ],
    openings: [
      ...layout.doors.map((l) => ({ kind: "door" as const, ...ends(l) })),
      ...layout.windows.map((l) => ({ kind: "window" as const, ...ends(l) })),
      ...layout.passages.map((l) => ({ kind: "passage" as const, ...ends(l) })),
    ],
    rooms: layout.rooms.map(([name, kind, ...outline]) => ({ name, kind, corners: outline.map(([x, y]) => px(x, y)) })),
    notes: [],
  };
  return { plan, width: Math.round(width * zoom + margin * 2), height: Math.round(height * zoom + margin * 2) };
}

/** An L-shaped family house, in feet. */
const house: Layout = {
  outer: [[0, 0], [52, 0], [52, 24], [34, 24], [34, 38], [0, 38]],
  inner: [
    [0, 14, 52, 14],
    [0, 18, 52, 18],
    [12, 0, 12, 14],
    [20, 0, 20, 14],
    [34, 0, 34, 14],
    [34, 18, 34, 24],
    [44, 18, 44, 24],
    [20, 18, 20, 38],
    [20, 30, 34, 30],
  ],
  doors: [
    [4, 14, 6.7, 14], [15, 14, 17.5, 14], [25, 14, 27.7, 14], [38, 14, 40.7, 14],
    [37, 18, 39.5, 18], [46, 18, 48.5, 18], [25, 30, 27.7, 30], [8, 38, 11, 38], [34, 33, 34, 35.7],
  ],
  windows: [
    [3, 0, 9, 0], [14.5, 0, 17.5, 0], [23, 0, 31, 0], [38, 0, 47, 0], [0, 4, 0, 10], [0, 23, 0, 33],
    [52, 4, 52, 10], [52, 19.5, 52, 22.5], [13, 38, 18, 38], [22, 38, 30, 38], [38, 24, 41, 24],
  ],
  passages: [[6, 18, 12, 18], [24, 18, 30, 18], [20, 21, 20, 27]],
  rooms: [
    ["Bedroom 2", "bedroom", ...box(0, 0, 12, 14)],
    ["Bath", "bathroom", ...box(12, 0, 20, 14)],
    ["Bedroom 3", "bedroom", ...box(20, 0, 34, 14)],
    ["Primary bedroom", "bedroom", ...box(34, 0, 52, 14)],
    ["Hall", "hallway", ...box(0, 14, 52, 18)],
    ["Primary bath", "bathroom", ...box(34, 18, 44, 24)],
    ["Closet", "closet", ...box(44, 18, 52, 24)],
    ["Living room", "living", ...box(0, 18, 20, 38)],
    ["Kitchen", "kitchen", ...box(20, 18, 34, 30)],
    ["Laundry", "laundry", ...box(20, 30, 34, 38)],
  ],
};

/** A studio with a cut-off corner, in metres. */
const studio: Layout = {
  outer: [[0, 0], [9, 0], [9, 4], [6.5, 6.5], [0, 6.5]],
  inner: [[6, 0, 6, 2.6], [6, 2.6, 9, 2.6]],
  doors: [[6, 1.2, 6, 2], [0, 3, 0, 3.9]],
  windows: [[1, 0, 4, 0], [1.5, 6.5, 5, 6.5], [8.4, 4.6, 7.1, 5.9]],
  passages: [],
  rooms: [
    ["Studio", "living", [0, 0], [6, 0], [6, 2.6], [9, 2.6], [9, 4], [6.5, 6.5], [0, 6.5]],
    ["Bath", "bathroom", ...box(6, 0, 9, 2.6)],
  ],
};

/** Twelve rooms either side of a long corridor, in metres. */
function office(): Layout {
  const top = [0, 3.2, 7, 9.6, 14, 17.5, 22];
  const bottom = [0, 4.5, 7.2, 11, 14.8, 18, 22];
  const layout: Layout = { outer: box(0, 0, 22, 12), inner: [[0, 5, 22, 5], [0, 7, 22, 7]], doors: [], windows: [], passages: [], rooms: [["Corridor", "hallway", ...box(0, 5, 22, 7)]] };
  for (const [edges, from, to, wall, side] of [[top, 0, 5, 5, 0], [bottom, 7, 12, 7, 12]] as const) {
    for (let i = 0; i < 6; i++) {
      const [a, b] = [edges[i]!, edges[i + 1]!];
      if (i > 0) layout.inner.push([a, from, a, to]);
      layout.doors.push([a + 0.5, wall, a + 1.4, wall]);
      layout.windows.push([a + 0.8, side, b - 0.8, side]);
      layout.rooms.push([`Office ${layout.rooms.length}`, "office", ...box(a, from, b, to)]);
    }
  }
  layout.doors.push([0, 5.5, 0, 6.5]);
  layout.windows.push([22, 5.4, 22, 6.6]);
  return layout;
}

const furnished = (zoom: number, margin: number): Drawing["furniture"] =>
  // Beds, a sofa, a table, kitchen counters and bathroom fittings, in feet.
  ([[2, 1.5, 5, 6.5], [23, 1.5, 6, 6.5], [40, 1.5, 6.5, 6.5], [1.5, 24, 3, 8], [8, 26, 5, 3], [21, 28, 12, 1.6], [13, 1.2, 3, 5], [17, 1.5, 2, 2.5], [35, 21, 5, 2.2]] as const).map(
    ([x, y, w, h]) => [margin + x * zoom, margin + y * zoom, w * zoom, h * zoom],
  );

const FOOT = 0.3048;

export const CASES: Record<string, Drawing> = {
  apartment: { plan: samplePlan, ...SAMPLE_IMAGE, units: { name: "ft", pixelsPerUnit: 30 }, walls: "solid" },
  house: { ...place(house, 34, 170, FOOT, [0.6, 0.45]), units: { name: "ft", pixelsPerUnit: 34 }, walls: "hollow", furniture: furnished(34, 170) },
  photo: { ...place(house, 15, 160, FOOT, [0.6, 0.45]), units: { name: "ft", pixelsPerUnit: 15 }, walls: "solid", furniture: furnished(15, 160), worn: true },
  studio: { ...place(studio, 120, 120, 1, [0.2, 0.12]), units: null, walls: "solid" },
  office: { ...place(office(), 90, 170, 1, [0.25, 0.12]), units: { name: "m", pixelsPerUnit: 90 }, walls: "hollow" },
};

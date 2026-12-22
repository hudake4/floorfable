import { buildPlan } from "../lib/plan/build.ts";
import type { Plan } from "../lib/plan/model.ts";
import type { OpeningKind, RawPlan, RoomKind } from "../lib/plan/schema.ts";

export type Line = [startX: number, startZ: number, endX: number, endZ: number];
export type Corner = [x: number, z: number];
type Layout = {
  outer: Line[];
  inner?: Line[];
  doors?: Line[];
  windows?: Line[];
  rooms: [name: string, kind: RoomKind, ...corners: Corner[]][];
};

const PIXELS_PER_METER = 100;

export function rect(left: number, top: number, right: number, bottom: number): Corner[] {
  return [
    [left, top],
    [right, top],
    [right, bottom],
    [left, bottom],
  ];
}

export function around(corners: Corner[]): Line[] {
  return corners.map((corner, index) => [...corner, ...(corners[(index + 1) % corners.length] ?? corner)]);
}

export function buildHome({ outer, inner = [], doors = [], windows = [], rooms }: Layout, isMarkedRight = true): Plan {
  return buildPlan({
    problem: null,
    dimensions: [{ meters: 10, start: { x: 0, y: 0 }, end: { x: 1000, y: 0 } }],
    estimated_width_meters: null,
    walls: [
      ...outer.map((ends) => ({ ...endsOf(ends), thickness: 20, exterior: isMarkedRight })),
      ...inner.map((ends) => ({ ...endsOf(ends), thickness: 12, exterior: !isMarkedRight })),
    ],
    openings: [...openingsOf("door", doors), ...openingsOf("window", windows)],
    rooms: rooms.map(([name, kind, ...corners]) => ({ name, kind, corners: corners.map(([x, z]) => pixelAt(x, z)) })),
    notes: [],
  });
}

function openingsOf(kind: OpeningKind, lines: Line[]): RawPlan["openings"] {
  return lines.map((ends) => ({ kind, ...endsOf(ends) }));
}

function endsOf([startX, startZ, endX, endZ]: Line): Pick<RawPlan["walls"][number], "start" | "end"> {
  return { start: pixelAt(startX, startZ), end: pixelAt(endX, endZ) };
}

function pixelAt(x: number, z: number): { x: number; y: number } {
  return { x: x * PIXELS_PER_METER, y: z * PIXELS_PER_METER };
}

export function threeRooms(doors: Line[], isMarkedRight = true): Plan {
  return buildHome(
    {
      outer: around(rect(0, 0, 10, 6)),
      inner: [
        [3, 0, 3, 6],
        [7, 0, 7, 6],
      ],
      doors: [[3, 2, 3, 2.9], [7, 2, 7, 2.9], ...doors],
      rooms: [
        ["Hall", "hallway", ...rect(0, 0, 3, 6)],
        ["Living", "living", ...rect(3, 0, 7, 6)],
        ["Garage", "garage", ...rect(7, 0, 10, 6)],
      ],
    },
    isMarkedRight,
  );
}

export function courtyard(gap: number, door: "end" | "side" = "end"): Plan {
  const left = 5 - gap / 2;
  const right = 5 + gap / 2;
  const mainRoom: Corner[] = [
    [0, 0],
    [10, 0],
    [10, 4],
    [left, 4],
    [left, 8],
    [0, 8],
  ];
  const outline: Corner[] = [
    [0, 0],
    [10, 0],
    [10, 8],
    [right, 8],
    [right, 4],
    [left, 4],
    [left, 8],
    [0, 8],
  ];
  const sideDoors: Line[] = [
    [left, 5.5, left, 6.4],
    [right, 5.5, right, 6.4],
  ];
  return buildHome({
    outer: around(outline),
    inner: [[right, 4, 10, 4]],
    windows: door === "end" ? [[left, 5, left, 6]] : [],
    doors: door === "end" ? [[4.6, 4, 5.4, 4]] : sideDoors,
    rooms: [
      ["Living", "living", ...mainRoom],
      ["Garage", "garage", ...rect(right, 4, 10, 8)],
    ],
  });
}

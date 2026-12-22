import { itemAt } from "../lib/item-at.ts";
import { buildPlan } from "../lib/plan/build.ts";
import type { Spot } from "../lib/plan/geometry.ts";
import type { Plan } from "../lib/plan/model.ts";
import type { OpeningKind, Pixel, RawPlan, RoomKind } from "../lib/plan/schema.ts";
import { around, rect } from "./homes.ts";
import type { Corner, Line } from "./homes.ts";

export type Layout = {
  walls: Line[];
  doors?: Line[];
  windows?: Line[];
  passages?: Line[];
  rooms: [name: string, kind: RoomKind, ...corners: Corner[]][];
};

const PIXELS_PER_METER = 100;
const PAGE_CENTER = 2000;
const L_SHAPE: Corner[] = [
  [0, 0],
  [3, 0],
  [3, 2.5],
  [6, 2.5],
  [6, 6],
  [0, 6],
];

export function drawHome({ walls, doors = [], windows = [], passages = [], rooms }: Layout, degrees = 0): Plan {
  const pixelAt = (x: number, y: number): Pixel => {
    const turned = turn(x, y, degrees);
    return { x: PAGE_CENTER + turned.x * PIXELS_PER_METER, y: PAGE_CENTER + turned.z * PIXELS_PER_METER };
  };
  const endsOf = ([startX, startY, endX, endY]: Line) => ({
    start: pixelAt(startX, startY),
    end: pixelAt(endX, endY),
  });
  const openingsOf = (kind: OpeningKind, lines: Line[]): RawPlan["openings"] =>
    lines.map((line) => ({ kind, ...endsOf(line) }));
  const measured = itemAt(walls, 0);
  const [startX, startY, endX, endY] = measured;
  return buildPlan({
    problem: null,
    dimensions: [{ meters: Math.hypot(endX - startX, endY - startY), ...endsOf(measured) }],
    estimated_width_meters: null,
    walls: walls.map((line) => ({ ...endsOf(line), thickness: 12, exterior: true })),
    openings: [...openingsOf("door", doors), ...openingsOf("window", windows), ...openingsOf("passage", passages)],
    rooms: rooms.map(([name, kind, ...corners]) => ({ name, kind, corners: corners.map(([x, y]) => pixelAt(x, y)) })),
    notes: [],
  });
}

export function spotIn([width, depth]: Corner, degrees: number): (x: number, y: number) => Spot {
  return (x, y) => turn(x - width / 2, y - depth / 2, degrees);
}

export function singleRoom(kind: RoomKind, [width, depth]: Corner, degrees = 0): Plan {
  return drawHome(
    { ...closedRoom(kind, width, depth), doors: [[0.2, depth, Math.min(1, width - 0.2), depth]] },
    degrees,
  );
}

export function roomWithoutDoor(kind: RoomKind, [width, depth]: Corner, degrees = 0): Plan {
  return drawHome(closedRoom(kind, width, depth), degrees);
}

export function roomInAnL(kind: RoomKind, degrees: number): Plan {
  return drawHome(
    {
      walls: around(L_SHAPE),
      doors: [[4, 6, 4.9, 6]],
      windows: [[0, 1, 0, 2.5]],
      rooms: [["Room", kind, ...L_SHAPE]],
    },
    degrees,
  );
}

function closedRoom(kind: RoomKind, width: number, depth: number): Layout {
  const corners = rect(0, 0, width, depth);
  return { walls: around(corners), rooms: [["Room", kind, ...corners]] };
}

function turn(x: number, y: number, degrees: number): Spot {
  const angle = (degrees * Math.PI) / 180;
  return { x: x * Math.cos(angle) - y * Math.sin(angle), z: x * Math.sin(angle) + y * Math.cos(angle) };
}

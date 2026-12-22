import { itemAt } from "../lib/item-at.ts";
import { cornersOf, footprint, wallBox } from "../lib/plan/box.ts";
import type { Box } from "../lib/plan/box.ts";
import type { Piece } from "../lib/plan/furniture/catalog.ts";
import { DOOR_CLEARANCE, TALL } from "../lib/plan/furniture/layout.ts";
import { isInside } from "../lib/plan/geometry.ts";
import type { Spot } from "../lib/plan/geometry.ts";
import type { Plan } from "../lib/plan/model.ts";

type Outlines = { walls: Spot[][]; doors: Spot[][]; windows: Spot[][] };

const SPACING = 0.05;
const SHRUNK_BY = 0.002;
const KEPT_CLEAR_AT_WINDOWS = 0.3;

export function findFaults(plan: Plan, pieces: Piece[]): string[] {
  const outlines = outlinesOf(plan);
  return pieces.flatMap((piece) => {
    const { width, depth } = piece;
    const points = pointsIn({ ...footprint(piece), width: width - SHRUNK_BY, depth: depth - SHRUNK_BY });
    const isIn = (outline: Spot[]) => points.some((point) => isInside(point, outline));
    const isInOneRoom = plan.rooms.some(({ corners }) => points.every((point) => isInside(point, corners)));
    const others = pieces.filter((other) => other !== piece && isIn(cornersOf(footprint(other))));
    return [
      ...(isInOneRoom ? [] : [`${piece.type} isn't inside one room`]),
      ...(outlines.walls.some(isIn) ? [`${piece.type} is in a wall`] : []),
      ...(outlines.doors.some(isIn) ? [`${piece.type} is in front of a door`] : []),
      ...(piece.height > TALL && outlines.windows.some(isIn) ? [`${piece.type} covers a window`] : []),
      ...others.map(({ type }) => `${piece.type} is in a ${type}`),
    ];
  });
}

function outlinesOf({ walls }: Plan): Outlines {
  const openings = walls.flatMap((wall) => wall.openings.map((opening) => ({ wall, opening })));
  const isWindow = ({ opening }: (typeof openings)[number]) => opening.kind === "window";
  return {
    walls: walls.map((wall) => cornersOf(wallBox(wall))),
    doors: openings
      .filter((place) => !isWindow(place))
      .map(({ wall, opening }) => cornersOf(wallBox(wall, opening, DOOR_CLEARANCE))),
    windows: openings
      .filter((place) => isWindow(place))
      .map(({ wall, opening }) => cornersOf(wallBox(wall, opening, KEPT_CLEAR_AT_WINDOWS))),
  };
}

function pointsIn(box: Box): Spot[] {
  const corners = cornersOf(box);
  const start = itemAt(corners, 0);
  const side = itemAt(corners, 1);
  const front = itemAt(corners, 3);
  const across = Math.ceil(box.width / SPACING);
  const down = Math.ceil(box.depth / SPACING);
  return Array.from({ length: across + 1 }, (_, column) =>
    Array.from({ length: down + 1 }, (__, row) => ({
      x: start.x + ((side.x - start.x) * column) / across + ((front.x - start.x) * row) / down,
      z: start.z + ((side.z - start.z) * column) / across + ((front.z - start.z) * row) / down,
    })),
  ).flat();
}

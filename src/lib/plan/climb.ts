import type { Plan } from "./model.ts";
import { line } from "./path.ts";
import type { Point } from "./path.ts";
import { gapAlong, gapToWalls, OVER_WALLS, WALL_GAP, wallBlocks } from "./wall-gaps.ts";
import type { Block } from "./wall-gaps.ts";

const SIDESTEPS = [0.15, 0.3, 0.5, 0.75, 1, 1.5];
const DIRECTIONS = 16;
const ROUNDING = 1e-6;

export function climbOverWalls(start: Point, plan: Plan): Point[] {
  if (start.y >= OVER_WALLS) {
    return [start];
  }
  const blocks = wallBlocks(plan);
  if (gapAlong(start, over(start), blocks) >= WALL_GAP) {
    return line(start, over(start));
  }
  const room = Math.min(WALL_GAP, gapToWalls(start, blocks) - ROUNDING);
  const aside = findSidestep(start, blocks, room);
  return aside ? [...line(start, aside), ...line(aside, over(aside)).slice(1)] : line(start, over(start));
}

function findSidestep(start: Point, blocks: Block[], room: number): Point | undefined {
  const spots = SIDESTEPS.flatMap((reach) =>
    Array.from({ length: DIRECTIONS }, (_, index) => sidestep(start, reach, (index * Math.PI * 2) / DIRECTIONS)),
  );
  const climbsWith = (gap: number): Point | undefined =>
    spots.find((spot) => gapAlong(spot, over(spot), blocks) >= gap && gapAlong(start, spot, blocks) >= room);
  return climbsWith(WALL_GAP) ?? climbsWith(room);
}

function sidestep(from: Point, reach: number, angle: number): Point {
  return { x: from.x + Math.cos(angle) * reach, y: from.y, z: from.z + Math.sin(angle) * reach };
}

function over(point: Point): Point {
  return { ...point, y: OVER_WALLS };
}

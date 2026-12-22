import { line } from "./path.ts";
import type { Point } from "./path.ts";
import { blocksAround, CAMERA_GAP, gapAlong, gapToBlocks, OVER_WALLS } from "./wall-gaps.ts";
import type { Block } from "./wall-gaps.ts";

const SIDESTEPS = [0.15, 0.3, 0.5, 0.75, 1, 1.5];
const DIRECTIONS = 16;
const ROUNDING = 1e-6;

export function climbOverWalls(start: Point, blocks: Block[]): Point[] {
  if (start.y >= OVER_WALLS) {
    return [start];
  }
  if (canClimb(start, blocks, CAMERA_GAP)) {
    return line(start, over(start));
  }
  const aside = findSidestep(start, blocks);
  return aside ? [...line(start, aside), ...line(aside, over(aside)).slice(1)] : line(start, over(start));
}

function findSidestep(start: Point, blocks: Block[]): Point | undefined {
  const avoidable = blocksAround(start, blocks);
  const room = Math.min(CAMERA_GAP, gapToBlocks(start, avoidable) - ROUNDING);
  const spots = SIDESTEPS.flatMap((reach) =>
    Array.from({ length: DIRECTIONS }, (_, index) => sidestep(start, reach, (index * Math.PI * 2) / DIRECTIONS)),
  );
  const climbsWith = (gap: number): Point | undefined =>
    spots.find((spot) => canClimb(spot, blocks, gap) && gapAlong(start, spot, avoidable) >= room);
  return climbsWith(CAMERA_GAP) ?? climbsWith(room);
}

function canClimb(from: Point, blocks: Block[], gap: number): boolean {
  return gapAlong(from, over(from), blocksAround(from, blocks)) >= gap;
}

function sidestep(from: Point, reach: number, angle: number): Point {
  return { x: from.x + Math.cos(angle) * reach, y: from.y, z: from.z + Math.sin(angle) * reach };
}

function over(point: Point): Point {
  return { ...point, y: OVER_WALLS };
}

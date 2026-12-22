import type { Spot } from "./geometry.ts";
import type { Plan } from "./model.ts";
import { between, spanOf } from "./path.ts";
import type { Point } from "./path.ts";
import { GLASS_THICKNESS, WALL_HEIGHT, wallPieces } from "./walls.ts";

export type Block = {
  origin: Spot;
  along: Spot;
  from: number;
  to: number;
  bottom: number;
  top: number;
  halfThickness: number;
};

export const OVER_WALLS = WALL_HEIGHT + 0.3;
export const CAMERA_GAP = 0.15;
const SEARCH_ROUNDS = 40;

export function wallBlocks(plan: Plan): Block[] {
  return plan.walls.flatMap((wall) => {
    const along = {
      x: (wall.end.x - wall.start.x) / wall.length,
      z: (wall.end.z - wall.start.z) / wall.length,
    };
    return wallPieces(wall).map(({ material, ...extent }) => ({
      ...extent,
      origin: wall.start,
      along,
      halfThickness: (material === "glass" ? GLASS_THICKNESS : wall.thickness) / 2,
    }));
  });
}

export function gapToBlocks(point: Point, blocks: Block[]): number {
  return Math.min(...blocks.map((block) => gapTo(block, point)));
}

export function blocksAround(point: Point, blocks: Block[]): Block[] {
  return blocks.filter((block) => gapTo(block, point) > 0);
}

export function gapAlong(from: Point, to: Point, blocks: Block[]): number {
  const middle = between(from, to, 0.5);
  const reach = spanOf(middle, from);
  let nearest = Infinity;
  for (const block of blocks) {
    const couldBeNearer = gapTo(block, middle) - reach < nearest;
    if (couldBeNearer) {
      nearest = Math.min(nearest, smallestGap(from, to, block));
    }
  }
  return nearest;
}

function smallestGap(from: Point, to: Point, block: Block): number {
  const gapAt = (share: number): number => gapTo(block, between(from, to, share));
  let start = 0;
  let end = 1;
  for (let round = 0; round < SEARCH_ROUNDS; round++) {
    const third = (end - start) / 3;
    if (gapAt(start + third) <= gapAt(end - third)) {
      end -= third;
    } else {
      start += third;
    }
  }
  return Math.min(gapTo(block, from), gapTo(block, to), gapAt((start + end) / 2));
}

function gapTo(block: Block, point: Point): number {
  const x = point.x - block.origin.x;
  const z = point.z - block.origin.z;
  const along = x * block.along.x + z * block.along.z;
  const across = Math.abs(z * block.along.x - x * block.along.z);
  return Math.hypot(
    Math.max(block.from - along, along - block.to, 0),
    Math.max(block.bottom - point.y, point.y - block.top, 0),
    Math.max(across - block.halfThickness, 0),
  );
}

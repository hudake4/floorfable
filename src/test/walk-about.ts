import { distanceToBox } from "../lib/plan/box.ts";
import type { Piece } from "../lib/plan/furniture/catalog.ts";
import { furnitureBarriers } from "../lib/plan/furniture/solid.ts";
import { isInside } from "../lib/plan/geometry.ts";
import type { Spot } from "../lib/plan/geometry.ts";
import type { Plan } from "../lib/plan/model.ts";
import { barrierBox, findBarriers, findStart, step } from "../lib/plan/walk.ts";
import type { Barrier } from "../lib/plan/walk.ts";

const STRIDE = 0.1;
const STRIDES: Spot[] = [
  { x: STRIDE, z: 0 },
  { x: -STRIDE, z: 0 },
  { x: 0, z: STRIDE },
  { x: 0, z: -STRIDE },
];
const CLOSE_ENOUGH_TO_MATTER = 1.8;

export function walkAbout(plan: Plan, start: Spot, barriers: Barrier[]): Spot[] {
  const nearbyBarriers = findNearby(barriers);
  const keyOf = ({ x, z }: Spot) => `${Math.round((x - start.x) / STRIDE)},${Math.round((z - start.z) / STRIDE)}`;
  const isIndoors = ({ x, z }: Spot) => Math.abs(x) < plan.width / 2 && Math.abs(z) < plan.depth / 2;
  const seen = new Map([[keyOf(start), start]]);
  for (const spot of seen.values()) {
    for (const next of STRIDES.map((stride) => step(spot, stride, nearbyBarriers(spot)))) {
      if (isIndoors(next) && !seen.has(keyOf(next))) {
        seen.set(keyOf(next), next);
      }
    }
  }
  return [...seen.values()];
}

export function reachableRooms(plan: Plan, start: Spot, barriers: Barrier[]): string[] {
  const spots = walkAbout(plan, start, barriers);
  return plan.rooms.filter(({ corners }) => spots.some((spot) => isInside(spot, corners))).map(({ name }) => name);
}

export function lostRooms(plan: Plan, pieces: Piece[]): string[] {
  const walls = findBarriers(plan);
  const solid = [...walls, ...furnitureBarriers(pieces)];
  const { at } = findStart(plan, solid);
  const stillReached = reachableRooms(plan, at, solid);
  return reachableRooms(plan, at, walls).filter((name) => !stillReached.includes(name));
}

function findNearby(barriers: Barrier[]): (spot: Spot) => Barrier[] {
  const known = new Map<string, Barrier[]>();
  return ({ x, z }) => {
    const square = { x: Math.floor(x) + 0.5, z: Math.floor(z) + 0.5 };
    const key = `${square.x},${square.z}`;
    const nearby =
      known.get(key) ??
      barriers.filter((barrier) => distanceToBox(square, barrierBox(barrier)) < CLOSE_ENOUGH_TO_MATTER);
    known.set(key, nearby);
    return nearby;
  };
}

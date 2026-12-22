import { distanceToBox, footprint } from "../box.ts";
import { distance } from "../geometry.ts";
import type { Spot } from "../geometry.ts";
import type { Plan } from "../model.ts";
import { BODY_RADIUS, findBarriers, step } from "../walk.ts";
import type { Piece } from "./catalog.ts";
import { PASSING_ROOM } from "./ground.ts";

const STRIDE = 0.05;
const STRIDES: Spot[] = [
  { x: STRIDE, z: 0 },
  { x: -STRIDE, z: 0 },
  { x: 0, z: STRIDE },
  { x: 0, z: -STRIDE },
];
const NOT_WORTH_MOVING = 0.15;

export function stepAside(at: Spot, plan: Plan, pieces: Piece[]): Spot {
  const boxes = pieces.map((piece) => footprint(piece));
  const hasRoom = (spot: Spot, room: number): boolean => boxes.every((box) => distanceToBox(spot, box) >= room);
  if (hasRoom(at, PASSING_ROOM)) {
    return at;
  }
  const walls = findBarriers(plan);
  const keyOf = ({ x, z }: Spot): string => `${Math.round((x - at.x) / STRIDE)},${Math.round((z - at.z) / STRIDE)}`;
  const seen = new Map([[keyOf(at), at]]);
  for (const spot of seen.values()) {
    if (hasRoom(spot, PASSING_ROOM)) {
      const canStay = hasRoom(at, BODY_RADIUS) && distance(spot, at) < NOT_WORTH_MOVING;
      return canStay ? at : spot;
    }
    for (const next of STRIDES.map((stride) => step(spot, stride, walls))) {
      if (!seen.has(keyOf(next))) {
        seen.set(keyOf(next), next);
      }
    }
  }
  return at;
}

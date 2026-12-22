import { distanceToBox } from "../box.ts";
import type { Box } from "../box.ts";
import { boundsOf, isInside } from "../geometry.ts";
import type { Spot } from "../geometry.ts";
import { BODY_RADIUS } from "../walk.ts";

const SPACING = 0.025;

export function findTightSpots(corners: Spot[], walls: Box[]): Spot[] {
  const { left, right, top, bottom } = boundsOf(corners);
  const spots: Spot[] = [];
  for (let x = left + SPACING / 2; x < right + SPACING; x += SPACING) {
    for (let z = top + SPACING / 2; z < bottom + SPACING; z += SPACING) {
      const spot = { x, z };
      if (isInside(spot, corners) && walls.every((wall) => distanceToBox(spot, wall) > BODY_RADIUS - SPACING)) {
        spots.push(spot);
      }
    }
  }
  return spots;
}

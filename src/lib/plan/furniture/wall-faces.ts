import { overlaps } from "../box.ts";
import type { Box } from "../box.ts";
import { boundsOf, clamp, isInside } from "../geometry.ts";
import type { Spot } from "../geometry.ts";
import type { Room } from "../model.ts";
import { away } from "../path.ts";

type Stretch = { from: number; to: number };
export type WallFace = Stretch & { origin: Spot; along: Spot; inward: Spot };

const SIDES = [-1, 1];
const INSETS = [0, 0.08, 0.16, 0.24];
const JUST_INSIDE = 0.04;
const DOT = 0.001;
const LOOK_STEP = 0.05;
const PRECISION = 0.001;

export function findWallFaces({ corners }: Room, walls: Box[]): WallFace[] {
  const { left, right, top, bottom } = boundsOf(corners);
  const around: Box = {
    at: { x: (left + right) / 2, z: (top + bottom) / 2 },
    along: { x: 1, z: 0 },
    width: right - left + 1,
    depth: bottom - top + 1,
  };
  const nearby = walls.filter((wall) => overlaps(wall, around));
  const isOpenFloor = (at: Spot, along: Spot): boolean => {
    const dot = { at, along, width: DOT, depth: DOT };
    return isInside(at, corners) && !nearby.some((wall) => overlaps(dot, wall));
  };
  return nearby.flatMap((wall) => SIDES.flatMap((side) => facesOnSide(wall, side, isOpenFloor)));
}

function facesOnSide(
  { at, along, width, depth }: Box,
  side: number,
  isOpenFloor: (at: Spot, along: Spot) => boolean,
): WallFace[] {
  const inward = { x: -along.z * side, z: along.x * side };
  for (const inset of INSETS) {
    const origin = away(at, inward, depth / 2 + inset);
    const isSeenFromRoom = (reach: number): boolean =>
      isOpenFloor(away(away(origin, along, reach), inward, JUST_INSIDE), along);
    const stretches = findStretches(-width / 2, width / 2, isSeenFromRoom);
    if (stretches.length > 0) {
      return stretches.map((stretch) => ({ origin, along, inward, ...stretch }));
    }
  }
  return [];
}

function findStretches(from: number, to: number, holds: (at: number) => boolean): Stretch[] {
  const count = Math.max(1, Math.ceil((to - from) / LOOK_STEP));
  const placeOf = (index: number): number => clamp(from + ((to - from) * index) / count, from, to);
  const looks = Array.from({ length: count + 1 }, (_, index) => holds(placeOf(index)));
  const stretches: Stretch[] = [];
  let start: number | null = null;
  for (const [index, isHeld] of [...looks, false].entries()) {
    if (isHeld && start === null) {
      start = index === 0 ? from : findEdge(placeOf(index - 1), placeOf(index), holds);
    }
    if (!isHeld && start !== null) {
      stretches.push({ from: start, to: index > count ? to : findEdge(placeOf(index), placeOf(index - 1), holds) });
      start = null;
    }
  }
  return stretches;
}

function findEdge(outside: number, inside: number, holds: (at: number) => boolean): number {
  let out = outside;
  let within = inside;
  while (Math.abs(within - out) > PRECISION) {
    const middle = (within + out) / 2;
    if (holds(middle)) {
      within = middle;
    } else {
      out = middle;
    }
  }
  return within;
}

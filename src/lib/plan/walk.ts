import { itemAt } from "../item-at.ts";
import { distanceToBox } from "./box.ts";
import type { Box } from "./box.ts";
import { boundsOf, clamp, distance, isInside, spotBetween } from "./geometry.ts";
import type { Segment, Spot } from "./geometry.ts";
import type { Plan } from "./model.ts";
import { distanceToWall, pointOnWall, wallPieces } from "./walls.ts";

export type Barrier = Segment & { length: number; halfThickness: number };

export const BODY_RADIUS = 0.18;
export const EYE_HEIGHT = 1.6;
export const HEAD_HEIGHT = 1.8;
const LONGEST_HOP = 0.05;
const PASSES_PER_HOP = 3;
const HEADINGS = 24;
const GRID_STEPS = 20;
const LOOK_STEP = 0.2;
const LOOK_LIMIT = 15;

export function findBarriers(plan: Plan): Barrier[] {
  return plan.walls.flatMap((wall) =>
    wallPieces(wall)
      .filter(({ bottom }) => bottom < HEAD_HEIGHT)
      .map(({ from, to }) => ({
        start: pointOnWall(wall, from),
        end: pointOnWall(wall, to),
        length: to - from,
        halfThickness: wall.thickness / 2,
      })),
  );
}

export function barrierBox({ start, end, length, halfThickness }: Barrier): Box {
  const along = { x: (end.x - start.x) / length, z: (end.z - start.z) / length };
  return { at: spotBetween(start, end, 0.5), along, width: length, depth: halfThickness * 2 };
}

export function step(from: Spot, move: Spot, barriers: Barrier[]): Spot {
  const hops = Math.max(1, Math.ceil(Math.hypot(move.x, move.z) / LONGEST_HOP));
  let at = from;
  for (let hop = 0; hop < hops; hop++) {
    at = settle({ x: at.x + move.x / hops, z: at.z + move.z / hops }, barriers);
  }
  return at;
}

function settle(spot: Spot, barriers: Barrier[]): Spot {
  let settled = spot;
  for (let pass = 0; pass < PASSES_PER_HOP; pass++) {
    for (const barrier of barriers) {
      settled = pushOut(settled, barrier);
    }
  }
  return settled;
}

function pushOut(spot: Spot, barrier: Barrier): Spot {
  const { start, end, length, halfThickness } = barrier;
  const unit = { x: (end.x - start.x) / length, z: (end.z - start.z) / length };
  const along = (spot.x - start.x) * unit.x + (spot.z - start.z) * unit.z;
  const across = -(spot.x - start.x) * unit.z + (spot.z - start.z) * unit.x;
  const nearAlong = clamp(along, 0, length);
  const nearAcross = clamp(across, -halfThickness, halfThickness);
  const gap = Math.hypot(along - nearAlong, across - nearAcross);
  if (gap >= BODY_RADIUS) {
    return spot;
  }

  const outward =
    gap > 0
      ? {
          along: nearAlong + ((along - nearAlong) / gap) * BODY_RADIUS,
          across: nearAcross + ((across - nearAcross) / gap) * BODY_RADIUS,
        }
      : { along, across: (across < 0 ? -1 : 1) * (halfThickness + BODY_RADIUS) };
  return {
    x: start.x + unit.x * outward.along - unit.z * outward.across,
    z: start.z + unit.z * outward.along + unit.x * outward.across,
  };
}

export function findStart(plan: Plan, barriers: Barrier[]): { at: Spot; heading: number } {
  const [largestRoom] = plan.rooms
    .filter(({ kind }) => kind !== "outdoor")
    .toSorted((first, second) => second.area - first.area);
  const at = largestRoom ? mostOpenSpot(largestRoom.corners, plan, barriers) : { x: 0, z: 0 };
  return { at, heading: findLongestView(at, barriers) };
}

function findLongestView(at: Spot, barriers: Barrier[]): number {
  let bestHeading = 0;
  let longest = -1;
  for (let turn = 0; turn < HEADINGS; turn++) {
    const heading = (turn / HEADINGS) * Math.PI * 2;
    const reach = clearDistance(at, heading, barriers);
    if (reach > longest) {
      longest = reach;
      bestHeading = heading;
    }
  }
  return bestHeading;
}

function mostOpenSpot(corners: Spot[], plan: Plan, barriers: Barrier[]): Spot {
  const boxes = barriers.map((barrier) => barrierBox(barrier));
  let best = itemAt(corners, 0);
  let bestGap = -1;
  for (const spot of gridOver(corners)) {
    if (!isInside(spot, corners)) {
      continue;
    }
    const gap = Math.min(
      ...plan.walls.map((wall) => distanceToWall(spot, wall)),
      ...boxes.map((box) => distanceToBox(spot, box)),
    );
    if (gap > bestGap) {
      best = spot;
      bestGap = gap;
    }
  }
  return best;
}

function gridOver(corners: Spot[]): Spot[] {
  const { left, right, top, bottom } = boundsOf(corners);
  const steps = Array.from({ length: GRID_STEPS - 1 }, (_, index) => index + 1);
  return steps.flatMap((across) =>
    steps.map((down) => ({
      x: left + ((right - left) * across) / GRID_STEPS,
      z: top + ((bottom - top) * down) / GRID_STEPS,
    })),
  );
}

export function isClear(spot: Spot, barriers: Barrier[]): boolean {
  return barriers.every((barrier) => pushOut(spot, barrier) === spot);
}

export function forward(heading: number): Spot {
  return { x: -Math.sin(heading), z: -Math.cos(heading) };
}

function clearDistance(from: Spot, heading: number, barriers: Barrier[]): number {
  const direction = forward(heading);
  for (let reach = LOOK_STEP; reach < LOOK_LIMIT; reach += LOOK_STEP) {
    const spot = { x: from.x + direction.x * reach, z: from.z + direction.z * reach };
    if (barriers.some((barrier) => distance(spot, pushOut(spot, barrier)) > 0)) {
      return reach;
    }
  }
  return 0;
}

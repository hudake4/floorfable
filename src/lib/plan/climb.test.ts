import { describe, expect, it } from "vitest";

import { findDoorway, flightFrom, fly, lookFrom, TEST_HOMES } from "../../test/flights.ts";
import { itemAt } from "../item-at.ts";
import { samplePlan } from "../sample.ts";
import { buildPlan } from "./build.ts";
import { planArrival } from "./entrance.ts";
import type { Flight } from "./flight.ts";
import type { Plan } from "./model.ts";
import type { Point } from "./path.ts";
import { surroundingsOf } from "./surroundings.ts";
import { gapAlong, gapToBlocks, CAMERA_GAP, wallBlocks } from "./wall-gaps.ts";
import type { Block } from "./wall-gaps.ts";
import { pointOnWall } from "./walls.ts";

const RECESS = 0.06;
const MOMENT = 0.01;
const apartment = buildPlan(samplePlan);
const BY_THE_DOOR_FRAME: Point[] = [
  { x: -4.719, y: 1.513, z: 4.277 },
  { x: -5.1766, y: 1.3, z: 4.1856 },
];

const scatter = (index: number, stride: number) => (index * stride) % 1;

function scatteredIn({ width, depth }: Plan): Point[] {
  return Array.from({ length: 200 }, (_, index) => ({
    x: (scatter(index, 0.7549) - 0.5) * width,
    y: 0.1 + scatter(index, 0.5698) * 2.6,
    z: (scatter(index, 0.4301) - 0.5) * depth,
  }));
}

function inWindowRecesses({ walls }: Plan): Point[] {
  return walls.flatMap((wall) =>
    wall.openings
      .filter(({ kind }) => kind === "window")
      .map(({ from, to }) => pointOnWall(wall, (from + to) / 2))
      .flatMap(({ x, z }) => [
        { x: x + RECESS, y: 1.5, z: z + RECESS },
        { x: x - RECESS, y: 1.5, z: z - RECESS },
      ]),
  );
}

function closestWhileClimbing(flight: Flight, blocks: Block[]): number {
  let from = flight.poseAt(0);
  let closest = Infinity;
  for (let seconds = MOMENT; from.climbing; seconds += MOMENT) {
    const to = flight.poseAt(seconds);
    closest = Math.min(closest, gapAlong(from, to, blocks));
    from = to;
  }
  return closest;
}

function findCloseCalls(plan: Plan, starts: Point[]): Point[] {
  const blocks = wallBlocks(plan);
  const surroundings = surroundingsOf(plan, []);
  const arrival = planArrival(surroundings);
  return starts.filter((start) => {
    const room = Math.min(CAMERA_GAP, gapToBlocks(start, blocks));
    return room > 0 && closestWhileClimbing(flightFrom(surroundings, arrival, lookFrom(start)), blocks) <= room - 0.01;
  });
}

describe("climbing out over the walls", () => {
  it.each([
    { x: 2, y: 1, z: -2 },
    { x: -3, y: 0.3, z: 1 },
    { ...findDoorway(apartment), y: 1.5 },
  ])("gets out from $x, $y, $z without passing through a wall", (start) => {
    const { poses } = fly(apartment, lookFrom(start));

    expect(itemAt(poses, 0).climbing).toBe(true);
    expect(itemAt(poses, -1).climbing).toBe(false);
    expect(poses.every((pose) => gapToBlocks(pose, wallBlocks(apartment)) > 0)).toBe(true);
  });

  it.each(TEST_HOMES)("keeps its distance from walls, doors and windows wherever it starts in $name", ({ plan }) => {
    expect(findCloseCalls(plan, [...scatteredIn(plan), ...inWindowRecesses(plan)])).toStrictEqual([]);
  });

  it("keeps its distance from the frame of the front door", () => {
    expect(findCloseCalls(apartment, BY_THE_DOOR_FRAME)).toStrictEqual([]);
  });
});

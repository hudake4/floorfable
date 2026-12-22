import { describe, expect, it } from "vitest";

import { STEPS, WALKING_FOV } from "../../test/flights.ts";
import { FLOWN_HOMES } from "../../test/flown-homes.ts";
import { itemAt } from "../item-at.ts";
import { FLIGHT_SECONDS } from "./flight.ts";
import type { FlightPose, Pose } from "./flight.ts";
import type { FrontDoor } from "./front-doors.ts";
import { isInside } from "./geometry.ts";
import type { Spot } from "./geometry.ts";
import type { Plan } from "./model.ts";
import { spanOf } from "./path.ts";
import type { Point } from "./path.ts";
import { EYE_HEIGHT } from "./walk.ts";
import { gapToBlocks, CAMERA_GAP, wallBlocks } from "./wall-gaps.ts";
import { WALL_HEIGHT } from "./walls.ts";

const POSE_KEYS = ["x", "y", "z", "heading", "pitch", "fov"] as const;

const largestDifference = (one: Pose, other: Pose) =>
  Math.max(...POSE_KEYS.map((key) => Math.abs(one[key] - other[key])));
const belowWallTops = (poses: FlightPose[]) => poses.filter(({ climbing, y }) => !climbing && y < WALL_HEIGHT);
const depthInside = ({ middle, inward }: FrontDoor, { x, z }: Point) =>
  (x - middle.x) * inward.x + (z - middle.z) * inward.z;
const isIndoors = ({ rooms }: Plan, point: Point) =>
  rooms.some(({ kind, corners }) => kind !== "outdoor" && isInside(point, corners));

function fastestPerSecond(poses: FlightPose[], read: (pose: FlightPose) => number): number {
  const changes = poses.slice(1).map((pose, index) => Math.abs(read(pose) - read(itemAt(poses, index))));
  return (Math.max(...changes) * STEPS) / FLIGHT_SECONDS;
}

function largestShareOfWay(poses: FlightPose[]): number {
  const moves = poses.slice(1).map((pose, index) => spanOf(itemAt(poses, index), pose));
  return Math.max(...moves) / moves.reduce((sum, move) => sum + move, 0);
}

const throughDoor = FLOWN_HOMES.flatMap(({ name, plan, flights }) =>
  flights.flatMap(({ arrival: { door }, poses }) => (door ? [{ name, plan, door, poses }] : [])),
);
const fromAbove = FLOWN_HOMES.flatMap(({ name, plan, flights }) =>
  flights.filter(({ arrival }) => !arrival.door).map(({ arrival, poses }) => ({ name, plan, arrival, poses })),
);

const roomAround = ({ rooms }: Plan, spot: Spot) =>
  itemAt(
    rooms.filter(({ corners }) => isInside(spot, corners)),
    0,
  );

describe.each(FLOWN_HOMES)("flying into $name", ({ plan, flights }) => {
  const blocks = wallBlocks(plan);

  it("starts where the camera is and ends on your feet", () => {
    const starts = flights.map(({ from, poses }) => largestDifference(itemAt(poses, 0), from));
    const ends = flights.map(({ arrival: { at, heading }, poses }) => {
      const end = itemAt(poses, -1);
      const landing = { x: at.x, y: EYE_HEIGHT, z: at.z, heading: end.heading, pitch: 0, fov: WALKING_FOV };
      return Math.max(largestDifference(end, landing), 1 - Math.cos(end.heading - heading));
    });

    expect(Math.max(...starts)).toBeLessThan(0.000005);
    expect(Math.max(...ends)).toBeLessThan(0.005);
  });

  it("stays clear of every wall once it's over them, down to the last step", () => {
    const gaps = flights.map(({ poses }) =>
      Math.min(...poses.filter(({ climbing }) => !climbing).map((pose) => gapToBlocks(pose, blocks))),
    );

    expect(Math.min(...gaps)).toBeGreaterThan(CAMERA_GAP - 0.01);
  });

  it("moves, turns and widens smoothly", () => {
    const turns = flights.map(({ poses }) => fastestPerSecond(poses, ({ heading }) => heading));
    const tilts = flights.map(({ poses }) => fastestPerSecond(poses, ({ pitch }) => pitch));
    const widenings = flights.flatMap(({ poses }) =>
      poses.slice(1).map(({ fov }, index) => fov - itemAt(poses, index).fov),
    );

    expect(Math.max(...turns)).toBeLessThan(6);
    expect(Math.max(...tilts)).toBeLessThan(6);
    expect(widenings.every((widening) => widening >= 0)).toBe(true);
    expect(Math.max(...flights.map(({ poses }) => largestShareOfWay(poses)))).toBeLessThan(6 / STEPS);
  });

  it("never flips over or looks up", () => {
    const pitches = flights.map(({ poses }) => poses.map(({ pitch }) => pitch));

    expect(Math.min(...pitches.map((flight) => Math.min(...flight)))).toBeGreaterThanOrEqual(-Math.PI / 2);
    expect(Math.max(...pitches.map((flight) => Math.max(...flight)))).toBeLessThan(0.001);
  });
});

describe("coming in", () => {
  it("goes through the front door, level, and never drops through a ceiling", () => {
    for (const { plan, door, poses } of throughDoor) {
      const low = belowWallTops(poses);
      const doorway = low.findIndex((pose) => depthInside(door, pose) >= 0);
      const crossing = itemAt(low, doorway);

      expect(depthInside(door, itemAt(low, 0))).toBeLessThan(0);
      expect(isIndoors(plan, itemAt(low, 0))).toBe(false);
      expect(doorway).toBeGreaterThan(0);
      expect(crossing.y).toBeCloseTo(EYE_HEIGHT);
      expect(Math.hypot(crossing.x - door.middle.x, crossing.z - door.middle.z)).toBeLessThan(0.05);
      expect(low.slice(doorway).every((pose) => depthInside(door, pose) >= 0)).toBe(true);
    }
  });

  it("comes straight down into the room when there's no way in", () => {
    for (const { plan, arrival, poses } of fromAbove) {
      const { corners } = roomAround(plan, arrival.at);

      expect(belowWallTops(poses).every((pose) => isInside(pose, corners))).toBe(true);
    }
  });

  it("covers homes with and without a way in", () => {
    const withoutWayIn = new Set(fromAbove.map(({ name }) => name));

    expect(withoutWayIn).toContain("no way in");
    expect(withoutWayIn).toContain("only a garage door");
    expect(new Set(throughDoor.map(({ name }) => name)).size + withoutWayIn.size).toBe(FLOWN_HOMES.length);
  });

  it("looks down until the ceiling is overhead when there's no door to come through", () => {
    const highestSights = fromAbove.map(({ poses }) => {
      const { pitch, fov } = itemAt(belowWallTops(poses), 0);
      return pitch + (fov / 2) * (Math.PI / 180);
    });

    expect(Math.max(...highestSights)).toBeLessThan(0);
  });
});

import { buildPlan } from "../../src/lib/plan/build.ts";
import { boundsOf, distance, middleOf } from "../../src/lib/plan/geometry.ts";
import type { Spot } from "../../src/lib/plan/geometry.ts";
import type { Plan, Room, Wall } from "../../src/lib/plan/model.ts";
import type { RawPlan } from "../../src/lib/plan/schema.ts";
import { distanceToWall, pointOnWall } from "../../src/lib/plan/walls.ts";

export type Scores = { size: number; walls: number; openings: number; rooms: number };
type FoundOpening = { isWindow: boolean; width: number; at: Spot };
type Pairing<Item> = { real: Item[]; found: Item[]; isSame: (real: Item, found: Item) => boolean };

const SMALLEST_TOLERANCE_METERS = 0.15;
const TOLERANCE_SHARE = 0.015;
const WALL_SAMPLE_METERS = 0.1;

export function score(truth: RawPlan, read: RawPlan, sizeIsPrinted: boolean): Scores {
  const real = buildPlan(truth);
  const found = tryToBuild(read);
  if (!found) {
    return { size: 0, walls: 0, openings: 0, rooms: 0 };
  }
  const size = Math.min(found.width / real.width, real.width / found.width);
  const comparable = sizeIsPrinted ? found : buildPlan({ ...read, dimensions: [], estimated_width_meters: real.width });
  const tolerance = Math.max(SMALLEST_TOLERANCE_METERS, Math.max(real.width, real.depth) * TOLERANCE_SHARE);
  return {
    size: sizeIsPrinted ? size : 1,
    walls: harmonicMean(wallsCovered(real, comparable, tolerance), wallsCovered(comparable, real, tolerance)),
    openings: matchOpenings(real, comparable, tolerance),
    rooms: matchRooms(real, comparable, tolerance),
  };
}

export function overall({ size, walls, openings, rooms }: Scores): number {
  return (size + walls + openings + rooms) / 4;
}

function tryToBuild(raw: RawPlan): Plan | null {
  try {
    return buildPlan(raw);
  } catch {
    return null;
  }
}

function harmonicMean(first: number, second: number): number {
  return first + second === 0 ? 0 : (2 * first * second) / (first + second);
}

function wallsCovered(plan: Plan, by: Plan, tolerance: number): number {
  const samples = plan.walls.flatMap((wall) => sampleWall(wall));
  const covered = samples.filter((spot) => by.walls.some((wall) => distanceToWall(spot, wall) < tolerance));
  return samples.length > 0 ? covered.length / samples.length : 0;
}

function sampleWall(wall: Wall): Spot[] {
  const samples: Spot[] = [];
  for (let along = 0; along <= wall.length; along += WALL_SAMPLE_METERS) {
    samples.push(pointOnWall(wall, along));
  }
  return samples;
}

function shareOfPairs<Item>({ real, found, isSame }: Pairing<Item>): number {
  const unpaired = [...found];
  let pairs = 0;
  for (const item of real) {
    const match = unpaired.findIndex((candidate) => isSame(item, candidate));
    if (match !== -1) {
      unpaired.splice(match, 1);
      pairs += 1;
    }
  }
  const total = real.length + found.length;
  return total > 0 ? (2 * pairs) / total : 1;
}

function matchOpenings(real: Plan, found: Plan, tolerance: number): number {
  return shareOfPairs({
    real: listOpenings(real),
    found: listOpenings(found),
    isSame: (first, second) =>
      first.isWindow === second.isWindow &&
      distance(first.at, second.at) < tolerance * 1.5 &&
      Math.abs(first.width - second.width) < tolerance * 2,
  });
}

function listOpenings(plan: Plan): FoundOpening[] {
  return plan.walls.flatMap((wall) =>
    wall.openings.map(({ kind, from, to }) => ({
      isWindow: kind === "window",
      width: to - from,
      at: pointOnWall(wall, (from + to) / 2),
    })),
  );
}

function matchRooms(real: Plan, found: Plan, tolerance: number): number {
  return shareOfPairs({
    real: real.rooms,
    found: found.rooms,
    isSame: (first, second) =>
      distance(middleOfRoom(first), middleOfRoom(second)) < tolerance * 2 &&
      Math.abs(second.area / first.area - 1) < 0.15,
  });
}

function middleOfRoom({ corners }: Room): Spot {
  const { left, right, top, bottom } = boundsOf(corners);
  return middleOf({ start: { x: left, z: top }, end: { x: right, z: bottom } });
}

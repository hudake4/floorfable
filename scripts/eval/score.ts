import { buildPlan, distance, distanceToWall, pointOnWall, type Plan, type Spot } from "../../src/lib/plan/build.ts";
import type { RawPlan } from "../../src/lib/plan/schema.ts";

export type Scores = { size: number; walls: number; openings: number; rooms: number };

/** Compares a reading with the truth. Every score runs from 0 to 1. */
export function score(truth: RawPlan, read: RawPlan, sizeIsPrinted: boolean): Scores {
  const real = buildPlan(truth);
  let found: Plan;
  try {
    found = buildPlan(read);
  } catch {
    return { size: 0, walls: 0, openings: 0, rooms: 0 };
  }
  const size = Math.min(found.width / real.width, real.width / found.width);
  // Nobody can know the size of a plan with no measurements, so judge only its shape.
  if (!sizeIsPrinted) found = buildPlan({ ...read, dimensions: [], estimated_width_meters: real.width });

  // Within 1.5% of the building's length, and never stricter than 15 cm.
  const close = Math.max(0.15, Math.max(real.width, real.depth) * 0.015);
  return {
    size: sizeIsPrinted ? size : 1,
    walls: f1(wallsCovered(real, found, close), wallsCovered(found, real, close)),
    openings: matchOpenings(real, found, close),
    rooms: matchRooms(real, found, close),
  };
}

export const overall = (s: Scores) => (s.size + s.walls + s.openings + s.rooms) / 4;

const f1 = (a: number, b: number) => (a + b === 0 ? 0 : (2 * a * b) / (a + b));

function wallsCovered(of: Plan, by: Plan, close: number): number {
  let hits = 0;
  let total = 0;
  for (const wall of of.walls) {
    for (let d = 0; d <= wall.length; d += 0.1) {
      total++;
      if (by.walls.some((w) => distanceToWall(pointOnWall(wall, d), w) < close)) hits++;
    }
  }
  return total ? hits / total : 0;
}

/** Pairs items off one to one, so finding the same thing twice doesn't count twice. */
function pairOff<T>(real: T[], found: T[], same: (a: T, b: T) => boolean): number {
  const left = [...found];
  let pairs = 0;
  for (const r of real) {
    const at = left.findIndex((f) => same(r, f));
    if (at < 0) continue;
    left.splice(at, 1);
    pairs++;
  }
  return real.length + found.length ? (2 * pairs) / (real.length + found.length) : 1;
}

function matchOpenings(real: Plan, found: Plan, close: number): number {
  const list = (plan: Plan) =>
    plan.walls.flatMap((w) => w.openings.map((o) => ({ window: o.kind === "window", width: o.to - o.from, at: pointOnWall(w, (o.from + o.to) / 2) })));
  return pairOff(list(real), list(found), (a, b) => a.window === b.window && distance(a.at, b.at) < close * 1.5 && Math.abs(a.width - b.width) < close * 2);
}

function matchRooms(real: Plan, found: Plan, close: number): number {
  const middle = (corners: Spot[]): Spot => ({
    x: (Math.min(...corners.map((c) => c.x)) + Math.max(...corners.map((c) => c.x))) / 2,
    z: (Math.min(...corners.map((c) => c.z)) + Math.max(...corners.map((c) => c.z))) / 2,
  });
  return pairOff(real.rooms, found.rooms, (a, b) => distance(middle(a.corners), middle(b.corners)) < close * 2 && Math.abs(b.area / a.area - 1) < 0.15);
}

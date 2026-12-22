import { describe, expect, it } from "vitest";

import { itemAt } from "../item-at.ts";
import { samplePlan } from "../sample.ts";
import { buildPlan } from "./build.ts";
import { isInside } from "./geometry.ts";
import type { Spot } from "./geometry.ts";
import { findBarriers, findStart, step } from "./walk.ts";

const METERS_PER_FOOT = 0.3048;
const STRIDE = 0.2;
const STRIDES: Spot[] = [
  { x: STRIDE, z: 0 },
  { x: -STRIDE, z: 0 },
  { x: 0, z: STRIDE },
  { x: 0, z: -STRIDE },
];

const plan = buildPlan(samplePlan);
const barriers = findBarriers(plan);

const at = (x: number, y: number): Spot => ({ x: (x - 20) * METERS_PER_FOOT, z: (y - 14) * METERS_PER_FOOT });
const keyOf = ({ x, z }: Spot) => `${Math.round(x / STRIDE)},${Math.round(z / STRIDE)}`;
const isIndoors = ({ x, z }: Spot) => Math.abs(x) < plan.width / 2 && Math.abs(z) < plan.depth / 2;

function exploreFrom(start: Spot): Spot[] {
  const seen = new Map([[keyOf(start), start]]);
  for (const spot of seen.values()) {
    for (const next of STRIDES.map((stride) => step(spot, stride, barriers))) {
      if (isIndoors(next) && !seen.has(keyOf(next))) {
        seen.set(keyOf(next), next);
      }
    }
  }
  return [...seen.values()];
}

describe("walking", () => {
  it("starts inside the largest room", () => {
    const byArea = plan.rooms.toSorted((first, second) => second.area - first.area);
    const largest = itemAt(byArea, 0);

    expect(isInside(findStart(plan, barriers).at, largest.corners)).toBe(true);
  });

  it("stops at walls and windows, even on one very slow frame", () => {
    expect(step(at(4, 6), { x: -5, z: 0 }, barriers).x).toBeGreaterThan(at(0, 0).x);
    expect(step(at(12, 6), { x: 5, z: 0 }, barriers).x).toBeLessThan(at(14, 0).x);
  });

  it("goes through doorways", () => {
    expect(step(at(16, 10), { x: -2, z: 0 }, barriers).x).toBeLessThan(at(13, 0).x);
    expect(step(at(4.5, 26), { x: 0, z: 2 }, barriers).z).toBeGreaterThan(at(0, 29).z);
  });

  it("slides along a wall instead of sticking to it", () => {
    const from = at(4, 14);
    const moved = step(from, { x: 1, z: -2 }, barriers);

    expect(moved.x - from.x).toBeCloseTo(1, 1);
    expect(moved.z).toBeGreaterThan(at(0, 12).z);
  });

  it("can reach every room on foot", () => {
    const reachable = exploreFrom(findStart(plan, barriers).at);
    const reached = plan.rooms.filter(({ corners }) => reachable.some((spot) => isInside(spot, corners)));

    expect(reached.map(({ name }) => name)).toStrictEqual(plan.rooms.map(({ name }) => name));
  });
});

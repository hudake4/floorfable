import { describe, expect, it } from "vitest";
import { samplePlan } from "../sample.ts";
import { buildPlan, isInside, type Spot } from "./build.ts";
import { findBarriers, findStart, step } from "./walk.ts";

const plan = buildPlan(samplePlan);
const barriers = findBarriers(plan);
const FOOT = 0.3048;
/** Feet from the sample's top left corner, to metres from its centre. */
const at = (x: number, y: number): Spot => ({ x: (x - 20) * FOOT, z: (y - 14) * FOOT });

describe("walking", () => {
  it("starts inside the largest room", () => {
    const largest = plan.rooms.reduce((a, b) => (b.area > a.area ? b : a));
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
    const size = 0.2;
    const key = (p: Spot) => `${Math.round(p.x / size)},${Math.round(p.z / size)}`;
    const { at: first } = findStart(plan, barriers);
    const seen = new Map([[key(first), first]]);
    for (const p of seen.values()) {
      for (const move of [{ x: size, z: 0 }, { x: -size, z: 0 }, { x: 0, z: size }, { x: 0, z: -size }]) {
        const next = step(p, move, barriers);
        const indoors = Math.abs(next.x) < plan.width / 2 && Math.abs(next.z) < plan.depth / 2;
        if (indoors && !seen.has(key(next))) seen.set(key(next), next);
      }
    }
    const reached = plan.rooms.filter((r) => [...seen.values()].some((p) => isInside(p, r.corners)));
    expect(reached.map((r) => r.name)).toEqual(plan.rooms.map((r) => r.name));
  });
});

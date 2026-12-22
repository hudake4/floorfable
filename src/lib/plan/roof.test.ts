import { describe, expect, it } from "vitest";
import { samplePlan } from "../sample.ts";
import { buildPlan, type Plan } from "./build.ts";
import { findRoof } from "./roof.ts";

const plan = buildPlan(samplePlan);
const covers = (p: Plan, x: number, z: number) => findRoof(p).some((s) => x >= s.x && x <= s.x + s.width && z >= s.z && z <= s.z + s.depth);
const middle = (p: Plan, i: number) => {
  const { corners } = p.rooms[i]!;
  return [corners.reduce((sum, c) => sum + c.x, 0) / corners.length, corners.reduce((sum, c) => sum + c.z, 0) / corners.length] as const;
};

describe("findRoof", () => {
  it("covers the home and nothing outside it", () => {
    const area = findRoof(plan).reduce((sum, s) => sum + s.width * s.depth, 0);
    expect(area / (plan.width * plan.depth)).toBeGreaterThan(0.95);
    for (const s of findRoof(plan)) {
      expect(s.x).toBeGreaterThan(-plan.width / 2 - 0.1);
      expect(s.x + s.width).toBeLessThan(plan.width / 2 + 0.1);
    }
  });

  it("covers a space no room was named for, but not an outdoor one", () => {
    const [x, z] = middle(plan, 0);
    expect(covers({ ...plan, rooms: plan.rooms.slice(1) }, x, z)).toBe(true);
    expect(covers({ ...plan, rooms: plan.rooms.map((r, i) => (i === 0 ? { ...r, kind: "outdoor" as const } : r)) }, x, z)).toBe(false);
  });
});

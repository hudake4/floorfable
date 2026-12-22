import { describe, expect, it } from "vitest";

import { itemAt } from "../item-at.ts";
import { samplePlan } from "../sample.ts";
import { buildPlan } from "./build.ts";
import { centroidOf } from "./geometry.ts";
import type { Spot } from "./geometry.ts";
import type { Plan } from "./model.ts";
import { findRoof } from "./roof.ts";

const plan = buildPlan(samplePlan);
const otherRooms = plan.rooms.slice(1);

const isCovered = (home: Plan, { x, z }: Spot) =>
  findRoof(home).some((slab) => x >= slab.x && x <= slab.x + slab.width && z >= slab.z && z <= slab.z + slab.depth);

describe("findRoof", () => {
  it("covers the home and nothing outside it", () => {
    const slabs = findRoof(plan);
    const area = slabs.reduce((sum, { width, depth }) => sum + width * depth, 0);

    expect(area / (plan.width * plan.depth)).toBeGreaterThan(0.95);

    for (const { x, width } of slabs) {
      expect(x).toBeGreaterThan(-plan.width / 2 - 0.1);
      expect(x + width).toBeLessThan(plan.width / 2 + 0.1);
    }
  });

  it("covers a space no room was named for, but not an outdoor one", () => {
    const room = itemAt(plan.rooms, 0);
    const middle = centroidOf(room.corners);

    expect(isCovered({ ...plan, rooms: otherRooms }, middle)).toBe(true);
    expect(isCovered({ ...plan, rooms: [{ ...room, kind: "outdoor" }, ...otherRooms] }, middle)).toBe(false);
  });
});

import { describe, expect, it } from "vitest";

import { findDoorway } from "../../test/flights.ts";
import { samplePlan } from "../sample.ts";
import { buildPlan } from "./build.ts";
import { between } from "./path.ts";
import type { Point } from "./path.ts";
import { gapAlong, gapToBlocks, wallBlocks } from "./wall-gaps.ts";

const SAMPLES = 5000;
const plan = buildPlan(samplePlan);
const blocks = wallBlocks(plan);
const BY_THE_DOOR_FRAME = { x: -5.1766, y: 1.3, z: 4.1856 };

const sampleGap = (from: Point, to: Point) =>
  Math.min(
    ...Array.from({ length: SAMPLES + 1 }, (_, index) => gapToBlocks(between(from, to, index / SAMPLES), blocks)),
  );

describe("gaps to walls", () => {
  it("finds the closest a move comes to a wall, even at a corner between two points", () => {
    const moves = Array.from({ length: 16 }, (_, index) => {
      const angle = (index * Math.PI) / 8;
      return {
        ...BY_THE_DOOR_FRAME,
        x: BY_THE_DOOR_FRAME.x + Math.cos(angle) * 0.5,
        z: BY_THE_DOOR_FRAME.z + Math.sin(angle) * 0.5,
      };
    });
    const errors = moves.map((to) =>
      Math.abs(gapAlong(BY_THE_DOOR_FRAME, to, blocks) - sampleGap(BY_THE_DOOR_FRAME, to)),
    );

    expect(Math.max(...errors)).toBeLessThan(0.0005);
  });

  it.each([
    { y: 1.85, gap: 0.2 },
    { y: 2.2, gap: 0 },
    { y: 3, gap: 0.5 },
  ])("measures $gap m at $y m up in a doorway, counting the part above the door", ({ y, gap }) => {
    expect(gapToBlocks({ ...findDoorway(plan), y }, blocks)).toBeCloseTo(gap);
  });
});

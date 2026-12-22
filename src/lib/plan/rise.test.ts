import { describe, expect, it } from "vitest";

import { itemAt } from "../item-at.ts";
import { samplePlan } from "../sample.ts";
import { buildPlan } from "./build.ts";
import { middleOf } from "./geometry.ts";
import { drawnHeight, lowestRise, nextRise, placesInWave, RISE_SECONDS, riseAt } from "./rise.ts";

const places = [0, 0.1, 0.37, 0.5, 0.92, 1];
const moments = Array.from({ length: 401 }, (_, index) => (index / 400) * RISE_SECONDS);

const stepsBetween = (values: number[]) => values.slice(1).map((value, index) => value - itemAt(values, index));

function areBothEndsRising(seconds: number): boolean {
  return riseAt(1, seconds) > 0 && riseAt(0, seconds) < 1;
}

describe("riseAt", () => {
  it.each(places)("starts flat and ends at exactly full height at %d", (place) => {
    expect(riseAt(place, 0)).toBe(0);
    expect(riseAt(place, RISE_SECONDS)).toBe(1);
    expect(riseAt(place, RISE_SECONDS + 5)).toBe(1);
  });

  it.each(places)("only goes up, in small steps and never past full height, at %d", (place) => {
    const heights = moments.map((seconds) => riseAt(place, seconds));
    const steps = stepsBetween(heights);

    expect(Math.min(...steps)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...steps)).toBeLessThan(0.02);
    expect(Math.max(...heights)).toBeLessThanOrEqual(1);
  });

  it("reaches walls in order, the last while the first is still rising", () => {
    for (const seconds of moments) {
      const heights = places.map((place) => riseAt(place, seconds));

      expect(Math.max(...stepsBetween(heights))).toBeLessThanOrEqual(0);
      expect(lowestRise(seconds)).toBeLessThanOrEqual(Math.min(...heights));
    }

    expect(moments.some((seconds) => areBothEndsRising(seconds))).toBe(true);
  });
});

describe("placesInWave", () => {
  const { walls } = buildPlan(samplePlan);

  it("runs from the first wall to the last, from left to right", () => {
    const all = placesInWave(walls);
    const first = middleOf(itemAt(walls, all.indexOf(0)));
    const last = middleOf(itemAt(walls, all.indexOf(1)));

    expect(all).toHaveLength(walls.length);
    expect(Math.min(...all)).toBe(0);
    expect(Math.max(...all)).toBe(1);
    expect(first.x).toBeLessThan(last.x);
  });

  it("copes with walls that share a place, and with none", () => {
    const wall = itemAt(walls, 0);

    expect(placesInWave([wall, wall])).toStrictEqual([0, 0]);
    expect(placesInWave([])).toStrictEqual([]);
  });
});

describe("drawnHeight", () => {
  it("draws flat walls as thin as card, and finished ones at exactly their own height", () => {
    expect(drawnHeight(0)).toBeCloseTo(0.01);
    expect(drawnHeight(1)).toBe(1);
  });
});

describe("nextRise", () => {
  it("keeps to the clock, and stops at the end", () => {
    expect(nextRise(0.5, 1 / 60)).toBeCloseTo(0.5 + 1 / 60);
    expect(nextRise(RISE_SECONDS - 0.001, 1 / 60)).toBe(RISE_SECONDS);
  });

  it("isn't used up by a slow frame", () => {
    expect(riseAt(0, nextRise(0, 10))).toBe(0);
  });
});

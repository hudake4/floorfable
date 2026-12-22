import { describe, expect, it } from "vitest";
import { samplePlan } from "../sample.ts";
import { buildPlan } from "./build.ts";
import { drawnHeight, lowestRise, nextRise, placesInWave, riseAt, RISE_SECONDS } from "./rise.ts";

const places = [0, 0.1, 0.37, 0.5, 0.92, 1];
const moments = Array.from({ length: 401 }, (_, i) => (i / 400) * RISE_SECONDS);

describe("riseAt", () => {
  it("starts flat and ends at exactly full height, everywhere on the plan", () => {
    for (const place of places) {
      expect(riseAt(place, 0)).toBe(0);
      expect(riseAt(place, RISE_SECONDS)).toBe(1);
      expect(riseAt(place, RISE_SECONDS + 5)).toBe(1);
    }
  });

  it("only ever goes up, and never past full height", () => {
    for (const place of places) {
      let before = 0;
      for (const seconds of moments) {
        const now = riseAt(place, seconds);
        expect(now).toBeGreaterThanOrEqual(before);
        expect(now).toBeLessThanOrEqual(1);
        before = now;
      }
    }
  });

  it("moves in small steps, with no jump at the end", () => {
    for (const place of places) moments.slice(1).forEach((seconds, i) => expect(riseAt(place, seconds) - riseAt(place, moments[i]!)).toBeLessThan(0.02));
  });

  it("reaches walls in order, the last while the first is still rising", () => {
    for (const seconds of moments) {
      places.slice(1).forEach((place, i) => expect(riseAt(place, seconds)).toBeLessThanOrEqual(riseAt(places[i]!, seconds)));
      for (const place of places) expect(lowestRise(seconds)).toBeLessThanOrEqual(riseAt(place, seconds));
    }
    expect(moments.some((seconds) => riseAt(1, seconds) > 0 && riseAt(0, seconds) < 1)).toBe(true);
  });
});

describe("placesInWave", () => {
  it("runs from the first wall to the last, from left to right", () => {
    const { walls } = buildPlan(samplePlan);
    const all = placesInWave(walls);
    expect(all).toHaveLength(walls.length);
    expect(Math.min(...all)).toBe(0);
    expect(Math.max(...all)).toBe(1);
    const middle = (i: number) => (walls[i]!.start.x + walls[i]!.end.x) / 2;
    expect(middle(all.indexOf(0))).toBeLessThan(middle(all.indexOf(1)));
  });

  it("copes with walls that share a place, and with none", () => {
    const [wall] = buildPlan(samplePlan).walls;
    expect(placesInWave([wall!, wall!])).toEqual([0, 0]);
    expect(placesInWave([])).toEqual([]);
  });
});

it("draws flat walls as thin as card, and finished ones at exactly their own height", () => {
  expect(drawnHeight(0)).toBeCloseTo(0.01);
  expect(drawnHeight(1)).toBe(1);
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

import { Color } from "three";
import { describe, expect, it } from "vitest";

import skyFile from "../../../../public/sky/sky.json";
import { daylight } from "../../../lib/daylight.ts";
import { itemAt } from "../../../lib/item-at.ts";
import { readSkyData } from "../../../lib/sky-data.ts";
import { skyRadiance } from "./air.ts";
import { BRIGHTEST_SKY, LOWEST_DRAWN, skyLight } from "./sky-light.ts";

const data = readSkyData(skyFile);
const VIEWS = [
  { up: 5, aside: 15 },
  { up: 20, aside: 90 },
  { up: 5, aside: 165 },
  { up: 70, aside: 90 },
];

function brightness(color: string): number {
  const { r: red, g: green, b: blue } = new Color(color);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function colorsAt(altitude: number): number[] {
  const { light, exposure, night } = skyLight(data, altitude);
  const lamps = [light.sun.color, light.sky.color, light.sky.bounce].map((color) => new Color(color));
  const views = VIEWS.map(({ up, aside }) => {
    const seen = skyRadiance(data, Math.max(altitude, LOWEST_DRAWN), up, aside).multiply(exposure);
    return new Color().setFromVector3(seen.divideScalar(1 + seen.length() / BRIGHTEST_SKY).multiplyScalar(1 - night));
  });
  return [...lamps, ...views].flatMap((color) => color.convertLinearToSRGB().toArray());
}

function largestChange(steps: number[][]): number {
  const changes = steps.slice(1).map((colors, step) => {
    const last = itemAt(steps, step);
    return Math.max(...colors.map((value, index) => Math.abs(value - itemAt(last, index))));
  });
  return Math.max(...changes);
}

describe("skyLight", () => {
  it("is as bright as the plain light at any hour", () => {
    for (let altitude = -30; altitude <= 90; altitude++) {
      const plain = daylight(altitude);
      const real = skyLight(data, altitude).light;

      expect(real.sun.intensity).toBe(plain.sun.intensity);
      expect(real.sky.intensity).toBe(plain.sky.intensity);
      expect(brightness(real.sky.color)).toBeCloseTo(brightness(plain.sky.color), 1);
      expect(brightness(real.sky.bounce)).toBeCloseTo(brightness(plain.sky.bounce), 1);
    }
  });

  it("never jumps, looking closer than one frame of a playing day", () => {
    const steps = Array.from({ length: 10_001 }, (_, step) => colorsAt(-20 + step / 100));

    expect(largestChange(steps)).toBeLessThan(0.01);
  });
});

import { describe, expect, it } from "vitest";

import skyFile from "../../../../public/sky/sky.json";
import { readSkyData } from "../../../lib/sky-data.ts";
import { skyRadiance, sunRadiance } from "./air.ts";

const data = readSkyData(skyFile);

describe("skyRadiance", () => {
  it("is blue at midday", () => {
    const { x: red, y: green, z: blue } = skyRadiance(data, 50, 45, 120);

    expect(blue).toBeGreaterThan(green);
    expect(green).toBeGreaterThan(red);
  });

  it("is orange where the sun sets, and dimmer on the other side", () => {
    const towards = skyRadiance(data, 0, 3, 10);
    const away = skyRadiance(data, 0, 3, 170);

    expect(towards.x).toBeGreaterThan(towards.y);
    expect(towards.y).toBeGreaterThan(towards.z);
    expect(away.length()).toBeLessThan(towards.length() / 2);
  });
});

describe("sunRadiance", () => {
  it("reddens as the sun sinks", () => {
    const warmth = [60, 20, 5, 0]
      .map((altitude) => sunRadiance(data, altitude))
      .map(({ x: red, z: blue }) => red / blue);

    expect(warmth).toStrictEqual(warmth.toSorted((lower, higher) => lower - higher));
  });
});

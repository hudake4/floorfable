import { describe, expect, it } from "vitest";

import { daylight, sunStrength } from "./daylight.ts";

describe("daylight", () => {
  it("has no sun at night, and more the higher it climbs", () => {
    expect(daylight(-20).sun.intensity).toBe(0);
    expect(sunStrength(-1)).toBe(0);

    const climb = [0, 5, 20, 60].map((altitude) => sunStrength(altitude));

    expect(climb).toStrictEqual(climb.toSorted((lower, higher) => lower - higher));

    for (const altitude of [-90, -12, -6, 0, 3, 50, 90]) {
      expect(daylight(altitude).view).toMatch(/^rgb\(\d+, \d+, \d+\)$/u);
    }
  });
});

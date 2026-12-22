import { Vector3 } from "three";
import { describe, expect, it } from "vitest";

import { US_CITIES, WORLD_CITIES } from "../../../lib/places.ts";
import { sunAt, sunDirection, sunTimes } from "../../../lib/sun.ts";
import type { Direction, Place } from "../../../lib/sun.ts";
import { skyFrame } from "./sky-frame.ts";

const EQUINOX = "2026-03-20";
const TOP_OF_PLAN: Direction = [0, 0, -1];

const inSky = (direction: Direction, facing: number) => new Vector3(...direction).applyMatrix4(skyFrame(facing));

function city(start: string): Place {
  const found = [...US_CITIES, ...WORLD_CITIES].find(({ name }) => name.startsWith(start));
  if (!found) {
    throw new Error(`${start} isn't one of the listed cities.`);
  }
  return found;
}

function sunInSky(place: Place, moment: "sunrise" | "noon" | "sunset", facing: number): Vector3 {
  const { sunrise, sunset } = sunTimes(EQUINOX, place);
  if (sunrise === null || sunset === null) {
    throw new Error(`The sun doesn't both rise and set in ${place.name}.`);
  }
  const minutes = { sunrise, noon: (sunrise + sunset) / 2, sunset }[moment];
  return inSky(sunDirection(sunAt({ place, date: EQUINOX, minutes, facing }), facing), facing);
}

const missBy = (actual: Vector3, expected: Direction) => actual.distanceTo(new Vector3(...expected));

describe("skyFrame", () => {
  it.each<{ side: string; facing: number; expected: Direction }>([
    { side: "north", facing: 0, expected: [0, 0, -1] },
    { side: "east", facing: 90, expected: [1, 0, 0] },
    { side: "south", facing: 180, expected: [0, 0, 1] },
    { side: "west", facing: 270, expected: [-1, 0, 0] },
  ])("points the top of a plan that faces $side to the $side", ({ facing, expected }) => {
    expect(missBy(inSky(TOP_OF_PLAN, facing), expected)).toBeCloseTo(0, 6);
  });

  it("keeps up pointing up", () => {
    expect(missBy(inSky([0, 1, 0], 215), [0, 1, 0])).toBeCloseTo(0, 6);
  });

  describe.each([0, 90, 215, 355])("on the equinox, with the plan facing %i degrees", (facing) => {
    it.each(["New York", "Sydney"])("has the sun rise in the east and set in the west in %s", (name) => {
      expect(missBy(sunInSky(city(name), "sunrise", facing), [1, 0, 0])).toBeCloseTo(0, 1);
      expect(missBy(sunInSky(city(name), "sunset", facing), [-1, 0, 0])).toBeCloseTo(0, 1);
    });

    it.each([
      { name: "New York", side: "south" },
      { name: "Sydney", side: "north" },
    ])("has the noon sun in the $side in $name", ({ name }) => {
      const place = city(name);
      const latitude = (place.latitude * Math.PI) / 180;

      expect(missBy(sunInSky(place, "noon", facing), [0, Math.cos(latitude), Math.sin(latitude)])).toBeCloseTo(0, 1);
    });
  });
});

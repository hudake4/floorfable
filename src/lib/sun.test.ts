import { describe, expect, it } from "vitest";

import { guessPlace, US_CITIES, WORLD_CITIES } from "./places.ts";
import { defaultSun, localTime, startOfDay, sunAt, sunDirection, sunTimes } from "./sun.ts";
import type { Direction, Place, SunTimes } from "./sun.ts";

const cities = [...US_CITIES, ...WORLD_CITIES];

function city(start: string): Place {
  const found = cities.find(({ name }) => name.startsWith(start));
  if (!found) {
    throw new Error(`${start} isn't one of the listed cities.`);
  }
  return found;
}

function completeTimes(date: string, place: Place): { sunrise: number; sunset: number } {
  const { sunrise, sunset }: SunTimes = sunTimes(date, place);
  if (sunrise === null || sunset === null) {
    throw new Error(`The sun doesn't both rise and set in ${place.name} on ${date}.`);
  }
  return { sunrise, sunset };
}

const rounded = (direction: Direction) => direction.map((part) => Math.round(part * 100) / 100 + 0);

const clock = (hours: number, minutes: number) => hours * 60 + minutes;

describe("sun position", () => {
  it.each([
    ["New York", "2026-12-21", clock(7, 17), clock(16, 32)],
    ["London", "2026-06-21", clock(4, 43), clock(21, 22)],
    ["Sydney", "2026-12-21", clock(5, 41), clock(20, 5)],
  ])("matches published sunrise and sunset in %s", (name, date, sunrise, sunset) => {
    const times = completeTimes(date, city(name));

    expect(Math.abs(times.sunrise - sunrise)).toBeLessThanOrEqual(2);
    expect(Math.abs(times.sunset - sunset)).toBeLessThanOrEqual(2);
  });

  it("stands in the south at midday in New York and in the north in Sydney", () => {
    const newYork = sunAt({ place: city("New York"), date: "2026-06-21", minutes: clock(12, 58), facing: 0 });

    expect(newYork.altitude).toBeCloseTo(90 - 40.71 + 23.44, 0);
    expect(Math.abs(newYork.azimuth - 180)).toBeLessThan(2);

    const { azimuth } = sunAt({ place: city("Sydney"), date: "2026-06-21", minutes: clock(11, 57), facing: 0 });

    expect(Math.min(azimuth, 360 - azimuth)).toBeLessThan(2);
  });

  it("copes with days that have no sunrise, or a sunset after midnight", () => {
    const north = { name: "Tromsø", latitude: 69.65, longitude: 18.96, zone: "Europe/Oslo" };

    expect(sunTimes("2026-06-21", north)).toStrictEqual({ sunrise: null, sunset: null });
    expect(sunTimes("2026-12-21", north)).toStrictEqual({ sunrise: null, sunset: null });

    const late = completeTimes("2026-06-21", city("Reykjavik"));

    expect(late.sunset).toBeLessThan(late.sunrise);
  });
});

describe("clocks", () => {
  it("follows summer time", () => {
    expect(new Date(startOfDay("2026-01-15", "America/New_York")).toISOString()).toBe("2026-01-15T05:00:00.000Z");
    expect(new Date(startOfDay("2026-07-15", "America/New_York")).toISOString()).toBe("2026-07-15T04:00:00.000Z");
    expect(new Date(startOfDay("2026-07-15", "Pacific/Auckland")).toISOString()).toBe("2026-07-14T12:00:00.000Z");
    expect(localTime(Date.parse("2026-07-15T03:30:00Z"), "America/New_York")).toStrictEqual({
      date: "2026-07-14",
      minutes: clock(23, 30),
    });
  });

  it("starts in daylight, whatever the hour", () => {
    expect(defaultSun(city("New York"), Date.parse("2026-12-21T17:00:00Z")).minutes).toBe(720);
    expect(defaultSun(city("New York"), Date.parse("2026-12-22T02:00:00Z"))).toMatchObject({
      date: "2026-12-21",
      minutes: 600,
    });
  });
});

describe("sunDirection", () => {
  it("follows the way the plan faces", () => {
    expect(rounded(sunDirection({ altitude: 0, azimuth: 90 }, 0))).toStrictEqual([1, 0, 0]);
    expect(rounded(sunDirection({ altitude: 0, azimuth: 180 }, 0))).toStrictEqual([0, 0, 1]);
    expect(rounded(sunDirection({ altitude: 0, azimuth: 90 }, 90))).toStrictEqual([0, 0, -1]);
    expect(rounded(sunDirection({ altitude: 90, azimuth: 0 }, 45))).toStrictEqual([0, 1, 0]);
  });
});

describe("places", () => {
  it("lists real places once each, in time zones browsers know", () => {
    expect(new Set(cities.map(({ name }) => name)).size).toBe(cities.length);

    const oddCities = cities.filter((place) => {
      const { sunrise, sunset } = completeTimes("2026-03-21", place);
      return Math.abs((sunrise + sunset) / 2 - 720) >= 135;
    });

    expect(oddCities).toStrictEqual([]);

    expect(guessPlace("America/Chicago").name).toBe("Chicago, Illinois");
    expect(guessPlace("Nowhere/Else").name).toBe("New York, New York");
  });
});

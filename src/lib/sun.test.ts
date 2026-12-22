import { describe, expect, it } from "vitest";
import { guessPlace, US_CITIES, WORLD_CITIES } from "./places.ts";
import { daylight, defaultSun, localTime, startOfDay, sunAt, sunDirection, sunStrength, sunTimes } from "./sun.ts";

const cities = [...US_CITIES, ...WORLD_CITIES];
const city = (name: string) => cities.find((c) => c.name.startsWith(name))!;
const clock = (hours: number, minutes: number) => hours * 60 + minutes;

describe("sun position", () => {
  it.each([
    ["New York", "2026-12-21", clock(7, 17), clock(16, 32)],
    ["London", "2026-06-21", clock(4, 43), clock(21, 22)],
    ["Sydney", "2026-12-21", clock(5, 41), clock(20, 5)],
  ])("matches published sunrise and sunset in %s", (name, date, sunrise, sunset) => {
    const times = sunTimes(date, city(name));
    expect(Math.abs(times.sunrise! - sunrise)).toBeLessThanOrEqual(2);
    expect(Math.abs(times.sunset! - sunset)).toBeLessThanOrEqual(2);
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
    expect(sunTimes("2026-06-21", north)).toEqual({ sunrise: null, sunset: null });
    expect(sunTimes("2026-12-21", north)).toEqual({ sunrise: null, sunset: null });
    const late = sunTimes("2026-06-21", city("Reykjavik"));
    expect(late.sunset!).toBeLessThan(late.sunrise!);
  });
});

describe("clocks", () => {
  it("follows summer time", () => {
    expect(new Date(startOfDay("2026-01-15", "America/New_York")).toISOString()).toBe("2026-01-15T05:00:00.000Z");
    expect(new Date(startOfDay("2026-07-15", "America/New_York")).toISOString()).toBe("2026-07-15T04:00:00.000Z");
    expect(new Date(startOfDay("2026-07-15", "Pacific/Auckland")).toISOString()).toBe("2026-07-14T12:00:00.000Z");
    expect(localTime(Date.parse("2026-07-15T03:30:00Z"), "America/New_York")).toEqual({ date: "2026-07-14", minutes: clock(23, 30) });
  });

  it("starts in daylight, whatever the hour", () => {
    expect(defaultSun(city("New York"), Date.parse("2026-12-21T17:00:00Z")).minutes).toBe(720);
    expect(defaultSun(city("New York"), Date.parse("2026-12-22T02:00:00Z"))).toMatchObject({ date: "2026-12-21", minutes: 600 });
  });
});

describe("sunDirection", () => {
  const near = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!));
  it("follows the way the plan faces", () => {
    near(sunDirection({ altitude: 0, azimuth: 90 }, 0), [1, 0, 0]);
    near(sunDirection({ altitude: 0, azimuth: 180 }, 0), [0, 0, 1]);
    // With the top of the plan facing east, the eastern sun is at the top.
    near(sunDirection({ altitude: 0, azimuth: 90 }, 90), [0, 0, -1]);
    near(sunDirection({ altitude: 90, azimuth: 0 }, 45), [0, 1, 0]);
  });
});

describe("daylight", () => {
  it("has no sun at night, and more the higher it climbs", () => {
    expect(daylight(-20).sun.intensity).toBe(0);
    expect(sunStrength(-1)).toBe(0);
    const climb = [0, 5, 20, 60].map(sunStrength);
    expect(climb).toEqual([...climb].sort((a, b) => a - b));
    for (const altitude of [-90, -12, -6, 0, 3, 50, 90]) expect(daylight(altitude).view).toMatch(/^rgb\(\d+, \d+, \d+\)$/);
  });
});

describe("places", () => {
  it("lists real places once each, in time zones browsers know", () => {
    expect(new Set(cities.map((c) => c.name)).size).toBe(cities.length);
    for (const c of cities) {
      // A mistyped longitude or zone would put midday far from noon. Alaska is the extreme, at just over two hours.
      const noon = sunTimes("2026-03-21", c);
      expect(Math.abs((noon.sunrise! + noon.sunset!) / 2 - 720), c.name).toBeLessThan(135);
    }
    expect(guessPlace("America/Chicago").name).toBe("Chicago, Illinois");
    expect(guessPlace("Nowhere/Else").name).toBe("New York, New York");
  });
});

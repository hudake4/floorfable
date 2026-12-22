import { describe, expect, it } from "vitest";
import { splitAmbient } from "./room-light.ts";
import { daylight } from "./sun.ts";

const white = { color: "#ffffff", bounce: "#ffffff", intensity: 2 };

describe("splitAmbient", () => {
  it("leaves the light as it was until the picture of a room arrives", () => {
    expect(splitAmbient(white, false)).toEqual({ room: 0, sky: 2 });
  });

  it("shares out the light without adding any", () => {
    const { room, sky } = splitAmbient(white, true);
    expect(room * Math.PI + sky).toBeCloseTo(2);
    expect(room).toBeGreaterThan(0);
  });

  it("dims the picture as the sun goes down, faster than the sky", () => {
    const at = (altitude: number) => splitAmbient(daylight(altitude).sky, true);
    const heights = [60, 20, 6, 0, -6, -12];
    const rooms = heights.map((altitude) => at(altitude).room);
    expect([...rooms].sort((a, b) => b - a)).toEqual(rooms);
    expect(at(-12).room / at(60).room).toBeLessThan(0.05);
    expect(at(-12).sky / at(60).sky).toBeGreaterThan(0.5);
  });
});

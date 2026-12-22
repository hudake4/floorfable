import { describe, expect, it } from "vitest";

import { daylight } from "../../lib/daylight.ts";
import { splitAmbient } from "./room-light.ts";

const white = { color: "#ffffff", bounce: "#ffffff", intensity: 2 };
const splitAt = (altitude: number) => splitAmbient(daylight(altitude).sky, true);

describe("splitAmbient", () => {
  it("leaves the light as it was until the picture of a room arrives", () => {
    expect(splitAmbient(white, false)).toStrictEqual({ room: 0, sky: 2 });
  });

  it("shares out the light without adding any", () => {
    const { room, sky } = splitAmbient(white, true);

    expect(room * Math.PI + sky).toBeCloseTo(2);
    expect(room).toBeGreaterThan(0);
  });

  it("dims the picture as the sun goes down, faster than the sky", () => {
    const rooms = [60, 20, 6, 0, -6, -12].map((altitude) => splitAt(altitude).room);

    expect(rooms.toSorted((one, other) => other - one)).toStrictEqual(rooms);
    expect(splitAt(-12).room / splitAt(60).room).toBeLessThan(0.05);
    expect(splitAt(-12).sky / splitAt(60).sky).toBeGreaterThan(0.5);
  });
});

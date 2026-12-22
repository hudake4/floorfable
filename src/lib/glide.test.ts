import { describe, expect, it } from "vitest";

import { glide } from "./glide.ts";

const WALKING = 2.2;

function glideFor(seconds: number, framesPerSecond: number, from: number, wanted: number) {
  let speed = from;
  let moved = 0;
  for (let frame = 0; frame < Math.round(seconds * framesPerSecond); frame++) {
    const next = glide(speed, wanted, 1 / framesPerSecond);
    ({ speed } = next);
    moved += next.moved;
  }
  return { speed, moved };
}

describe("glide", () => {
  it("picks up speed within a third of a second and never overshoots", () => {
    const { speed } = glideFor(0.33, 60, 0, WALKING);

    expect(speed).toBeGreaterThan(WALKING * 0.95);
    expect(speed).toBeLessThanOrEqual(WALKING);
  });

  it("covers the same ground whatever the frame rate", () => {
    const slow = glideFor(1, 30, 0, WALKING);
    const fast = glideFor(1, 240, 0, WALKING);

    expect(slow.moved).toBeCloseTo(fast.moved, 6);
    expect(slow.speed).toBeCloseTo(fast.speed, 6);
  });

  it("comes to a full stop soon after the key is let go, within a short step", () => {
    const { speed, moved } = glideFor(0.5, 60, WALKING, 0);

    expect(speed).toBe(0);
    expect(moved).toBeLessThan(0.2);
  });

  it("stands still when nothing is held", () => {
    expect(glide(0, 0, 1 / 60)).toStrictEqual({ speed: 0, moved: 0 });
  });
});

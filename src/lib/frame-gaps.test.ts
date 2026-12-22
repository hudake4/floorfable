import { describe, expect, it } from "vitest";

import { FrameGaps } from "./frame-gaps.ts";

function moveFor(gaps: FrameGaps, start: number, frame: number): number | null {
  for (let count = 0; count < 12; count++) {
    gaps.follow(start + count * frame);
  }
  const time = gaps.judge();
  gaps.pause();
  return time;
}

describe("the gaps between frames", () => {
  it("add up over short steps, without the rests in between", () => {
    const gaps = new FrameGaps();
    const judged = Array.from({ length: 6 }, (_, step) => moveFor(gaps, step * 5000, 33));

    expect(judged.slice(0, 2)).toStrictEqual([null, null]);
    expect(judged.find((time) => time !== null)).toBeCloseTo(33);
  });

  it("leave out the first frames, which are still getting going", () => {
    const gaps = new FrameGaps();
    for (const now of [0, 500, 1000]) {
      gaps.follow(now);
    }
    const start = 1000;
    for (let count = 1; count <= 60; count++) {
      gaps.follow(start + count * 16);
    }

    expect(gaps.judge()).toBeCloseTo(16);
    expect(gaps.judge()).toBeNull();
  });
});

import { describe, expect, it } from "vitest";

import { itemAt } from "./item-at.ts";
import { adjustPace, atFullPace, isStruggling, typicalFrame } from "./pace.ts";
import type { Pace } from "./pace.ts";
import { LAST_STEP, loadAt, MOVING_PICTURES } from "./pixel-budget.ts";

const REFRESH = 1000 / 60;
const view = { width: 1920, height: 1080 };
const loads = MOVING_PICTURES.map((_, step) => loadAt(step, view, 1));
const frames = (time: number, count = 30) => Array.from({ length: count }, () => time);

type Machine = { fullFrame: number; overhead?: number; refresh?: number };

function shownTime({ fullFrame, overhead = 2, refresh = REFRESH }: Machine, step: number): number {
  const drawing = overhead + (fullFrame * itemAt(loads, step)) / itemAt(loads, 0);
  return Math.ceil(drawing / refresh) * refresh;
}

function settleOn(machine: Machine, from = atFullPace()): Pace {
  let pace = from;
  for (let round = 0; round < 20; round++) {
    pace = adjustPace(pace, shownTime(machine, pace.step), loads);
  }
  return pace;
}

describe("adjustPace", () => {
  it("leaves a fast machine alone", () => {
    expect(settleOn({ fullFrame: 8 })).toStrictEqual(atFullPace());
  });

  it("wants to see slow frames twice before it gives anything up", () => {
    const once = adjustPace(atFullPace(), 40, loads);

    expect(once.step).toBe(0);
    expect(adjustPace(adjustPace(once, 16, loads), 40, loads).step).toBe(0);
    expect(adjustPace(once, 40, loads).step).toBeGreaterThan(0);
  });

  it("isn't put off by one slow moment, wherever it falls", () => {
    const tried = adjustPace(adjustPace(atFullPace(), 20, loads), 20, loads);
    const proven = adjustPace(tried, REFRESH, loads);

    for (const pace of [tried, proven]) {
      expect(adjustPace(adjustPace(pace, 18.1, loads), REFRESH, loads)).toStrictEqual(proven);
    }
  });

  it("keeps a step that makes frames smooth, however little was missing", () => {
    const tried = adjustPace(adjustPace(atFullPace(), 18.2, loads), 18.2, loads);

    expect(tried.step).toBeGreaterThan(0);
    expect(adjustPace(tried, REFRESH, loads)).toStrictEqual({ ...atFullPace(), step: tried.step });
  });

  it.each([16, 20, 30, 45, 70])("reaches 60 frames a second when a full frame takes %i ms", (fullFrame) => {
    const { step } = settleOn({ fullFrame });

    expect(step).toBeGreaterThan(0);
    expect(shownTime({ fullFrame }, step)).toBeCloseTo(REFRESH, 3);
  });

  it("gives up as little as it can", () => {
    expect(settleOn({ fullFrame: 20 }).step).toBeLessThan(settleOn({ fullFrame: 70 }).step);
  });

  it("goes back when a plainer picture is no quicker, as on a 50 or 30 Hz screen", () => {
    for (const rate of [50, 30]) {
      const pace = settleOn({ fullFrame: 5, refresh: 1000 / rate });

      expect(pace.step).toBe(0);
      expect(pace.settledFor).toHaveLength(1);
      expect(pace.settledFor[0]).toBeCloseTo(1000 / rate);
    }
  });

  it("doesn't take a passing slowdown for all the machine can do", () => {
    const settled = settleOn({ fullFrame: 5, refresh: 100 });

    expect(settled.step).toBe(0);
    expect(shownTime({ fullFrame: 24 }, settleOn({ fullFrame: 24 }, settled).step)).toBeCloseTo(REFRESH);
  });

  it("doesn't keep trying when frames go back and forth between two slow times", () => {
    let pace = atFullPace();
    for (let round = 0; round < 5; round++) {
      pace = settleOn({ fullFrame: 5, refresh: 22 }, settleOn({ fullFrame: 5, refresh: 40 }, pace));
    }

    expect(pace.step).toBe(0);
    expect(pace.settledFor).toHaveLength(2);
  });

  it("goes back when a step made nothing quicker, even if that time is well known", () => {
    const settled = settleOn({ fullFrame: 5, refresh: 50 });
    const tried = adjustPace(adjustPace(settled, 33, loads), 33, loads);

    expect(tried.step).toBeGreaterThan(0);

    const pace = settleOn({ fullFrame: 5, refresh: 50 }, tried);

    expect(pace.step).toBe(0);
    expect(isStruggling(pace)).toBe(false);
  });

  it("tries again if frames get much slower after it went back", () => {
    const settled = settleOn({ fullFrame: 5, refresh: 20 });

    expect(settleOn({ fullFrame: 15, refresh: 20 }, settled)).toStrictEqual(settled);
    expect(settleOn({ fullFrame: 38, refresh: 20 }, settled).step).toBeGreaterThan(0);
    expect(settleOn({ fullFrame: 5, refresh: 1000 / 30 }, settled).step).toBe(0);
  });

  it("stays with the plainest picture when that helps but isn't enough", () => {
    expect(settleOn({ fullFrame: 400 }).step).toBe(LAST_STEP);
  });
});

describe("typicalFrame", () => {
  it("waits for enough frames, but not for long on a slow machine", () => {
    expect(typicalFrame(frames(16, 49))).toBeNull();
    expect(typicalFrame(frames(16, 50))).toBeCloseTo(16);
    expect(typicalFrame(frames(100, 7))).toBeNull();
    expect(typicalFrame(frames(100, 8))).toBeCloseTo(100);
    expect(typicalFrame(frames(600, 5))).toBe(250);
  });

  it("forgives a few hiccups, but not steady stutter", () => {
    expect(typicalFrame([...frames(300, 3), ...frames(16, 45)])).toBeLessThan(17.8);
    expect(typicalFrame([...frames(16, 9), 900])).toBeNull();
    expect(typicalFrame([...frames(REFRESH * 2, 3), ...frames(REFRESH, 45)])).toBeLessThan(17.8);
    expect(typicalFrame([...frames(33, 20), ...frames(16, 40)])).toBeGreaterThan(18.5);
  });

  it("counts long frames that keep coming back", () => {
    const tenFrames = [...frames(REFRESH, 9), 50];
    const times = Array.from({ length: 5 }, () => tenFrames).flat();

    expect(typicalFrame(times)).toBeGreaterThan(17.8);
  });

  it("counts a refresh missed again and again, wherever the count starts", () => {
    for (const offset of [0, 1, 2, 3, 4]) {
      const fiveFrames = [...frames(REFRESH, 4), REFRESH * 2];
      const times = Array.from({ length: 12 }, () => fiveFrames)
        .flat()
        .slice(offset, offset + 48);

      expect(typicalFrame(times)).toBeGreaterThan(19);
    }
  });
});

describe("isStruggling", () => {
  it("waits until a plainer picture has proved itself", () => {
    const tried = adjustPace(adjustPace(atFullPace(), 1000 / 30, loads), 1000 / 30, loads);

    expect(tried.step).toBeGreaterThan(1);
    expect(isStruggling(tried)).toBe(false);
    expect(isStruggling(adjustPace(tried, REFRESH, loads))).toBe(true);
    expect(isStruggling(settleOn({ fullFrame: 5, refresh: 1000 / 30 }))).toBe(false);
  });
});

import { describe, expect, it } from "vitest";

import { FRAMES_TO_JUDGE, isTooSlow, pickQuality, readChoice } from "./quality.ts";

const laptop = { touch: false, cores: 8, memory: 8 };
const phone = { touch: true, cores: 8, memory: 8 };
const frames = (time: number, count = FRAMES_TO_JUDGE) => Array.from({ length: count }, () => time);

describe("pickQuality", () => {
  it("guesses from the device on a first visit", () => {
    expect(pickQuality({ chosen: null, device: laptop, tooSlow: false })).toBe("high");
    expect(pickQuality({ chosen: null, device: phone, tooSlow: false })).toBe("low");
    expect(pickQuality({ chosen: null, device: { ...laptop, cores: 2 }, tooSlow: false })).toBe("low");
    expect(pickQuality({ chosen: null, device: { ...laptop, memory: 2 }, tooSlow: false })).toBe("low");
  });

  it("starts high when the browser keeps the details to itself", () => {
    expect(pickQuality({ chosen: null, device: { touch: false }, tooSlow: false })).toBe("high");
  });

  it("drops to low when frames are slow", () => {
    expect(pickQuality({ chosen: null, device: laptop, tooSlow: true })).toBe("low");
  });

  it("never overrules a choice made by hand", () => {
    expect(pickQuality({ chosen: "high", device: phone, tooSlow: true })).toBe("high");
    expect(pickQuality({ chosen: "low", device: laptop, tooSlow: false })).toBe("low");
  });
});

describe("readChoice", () => {
  it("accepts only the two qualities", () => {
    expect(readChoice("high")).toBe("high");
    expect(readChoice("low")).toBe("low");

    for (const junk of [null, "", "HIGH", "medium", '{"quality":"high"}']) {
      expect(readChoice(junk)).toBeNull();
    }
  });
});

describe("isTooSlow", () => {
  it("waits for enough frames before judging", () => {
    expect(isTooSlow([])).toBe(false);
    expect(isTooSlow(frames(200, FRAMES_TO_JUDGE - 1))).toBe(false);
    expect(isTooSlow(frames(200))).toBe(true);
  });

  it("is happy with ordinary screens", () => {
    for (const rate of [144, 120, 60, 50]) {
      expect(isTooSlow(frames(1000 / rate))).toBe(false);
    }

    expect(isTooSlow(frames(1000 / 30))).toBe(true);
  });

  it("forgives a few hiccups", () => {
    expect(isTooSlow([...frames(300, FRAMES_TO_JUDGE / 2), ...frames(16, FRAMES_TO_JUDGE / 2)])).toBe(false);
  });

  it("judges by the latest frames only", () => {
    expect(isTooSlow([...frames(300), ...frames(16)])).toBe(false);
    expect(isTooSlow([...frames(16), ...frames(300)])).toBe(true);
  });
});

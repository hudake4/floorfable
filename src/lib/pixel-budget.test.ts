import { describe, expect, it } from "vitest";

import { itemAt } from "./item-at.ts";
import { isWorthSoftening, LAST_STEP, loadAt, MOVING_PICTURES, ratioWhileMoving } from "./pixel-budget.ts";

const laptop = { width: 1132, height: 800 };
const phone = { width: 390, height: 520 };
const wideScreen = { width: 4740, height: 1240 };
const steps = MOVING_PICTURES.map((_, step) => step);

describe("ratioWhileMoving", () => {
  it.each(steps)("keeps a sharp laptop screen within the budget of step %i", (step) => {
    const ratio = ratioWhileMoving(laptop, 2, step);

    expect(ratio).toBeLessThan(2);
    expect(laptop.width * laptop.height * ratio ** 2).toBeCloseTo(itemAt(MOVING_PICTURES, step).pixels, 0);
  });

  it("never gets softer than the limit, however large the view", () => {
    expect(ratioWhileMoving(wideScreen, 1)).toBe(0.8);
    expect(ratioWhileMoving(wideScreen, 1, LAST_STEP)).toBe(0.4);
  });

  it("copes with a view that has no size yet", () => {
    expect(ratioWhileMoving({ width: 0, height: 0 }, 2)).toBe(2);
  });
});

describe("isWorthSoftening", () => {
  it("is true of large and very sharp views", () => {
    expect(isWorthSoftening(laptop, 2)).toBe(true);
    expect(isWorthSoftening(wideScreen, 1)).toBe(true);
  });

  it("is false of a view that already fits the budget", () => {
    expect(isWorthSoftening(phone, 2)).toBe(false);
    expect(isWorthSoftening(laptop, 1)).toBe(false);
  });
});

describe("loadAt", () => {
  it.each([laptop, phone, wideScreen])("never grows from one step to the next", (view) => {
    const loads = steps.map((step) => loadAt(step, view, 2));

    expect(loads).toStrictEqual(loads.toSorted((first, second) => second - first));
    expect(loads.at(-1)).toBeLessThan(itemAt(loads, 0) / 2);
  });
});

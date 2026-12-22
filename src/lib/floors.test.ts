import { describe, expect, it } from "vitest";
import { addMargins, type Floor } from "./floors.ts";

const floor = (left: number, top: number, right: number, bottom: number, page = 0): Floor => ({ name: "Floor", page, box: { left, top, right, bottom } });
const rounded = ({ box }: Floor) => [box.left, box.top, box.right, box.bottom].map((v) => Number(v.toFixed(3)));

describe("addMargins", () => {
  it("adds room on every side but stays on the page", () => {
    expect(addMargins([floor(0.2, 0.2, 0.5, 0.5)]).map(rounded)).toEqual([[0.185, 0.185, 0.515, 0.515]]);
    expect(addMargins([floor(0, 0.01, 1, 0.99)]).map(rounded)).toEqual([[0, 0, 1, 1]]);
  });

  it("stops halfway to a floor beside, above or below it", () => {
    expect(addMargins([floor(0.1, 0.1, 0.5, 0.5), floor(0.51, 0.1, 0.9, 0.5)]).map(rounded)).toEqual([
      [0.085, 0.085, 0.505, 0.515],
      [0.505, 0.085, 0.915, 0.515],
    ]);
    expect(addMargins([floor(0.1, 0.51, 0.5, 0.9), floor(0.1, 0.1, 0.5, 0.5)]).map((f) => rounded(f)[1])).toEqual([0.505, 0.085]);
  });

  it("ignores floors that aren't in the way", () => {
    const [first] = addMargins([floor(0.1, 0.1, 0.5, 0.5), floor(0.51, 0.1, 0.9, 0.5, 1), floor(0.51, 0.51, 0.9, 0.9)]);
    expect(rounded(first!)).toEqual([0.085, 0.085, 0.515, 0.515]);
  });
});

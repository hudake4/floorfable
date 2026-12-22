import { describe, expect, it } from "vitest";

import type { Wall } from "./model.ts";
import { wallPieces } from "./walls.ts";

const wall: Wall = {
  start: { x: 0, z: 0 },
  end: { x: 10, z: 0 },
  length: 10,
  thickness: 0.2,
  exterior: true,
  extendStart: 0,
  extendEnd: 0,
  openings: [
    { kind: "door", from: 1, to: 2 },
    { kind: "window", from: 4, to: 6 },
  ],
};

const piecesOver = (along: number) => wallPieces(wall).filter(({ from, to }) => from < along && to > along);

describe("wallPieces", () => {
  it("cuts a door to the floor and leaves a sill under a window", () => {
    expect(piecesOver(1.5).map(({ bottom }) => bottom)).toStrictEqual([2.05]);
    expect(piecesOver(5).map(({ material, bottom }) => [material, bottom])).toStrictEqual([
      ["wall", 0],
      ["glass", 0.9],
      ["wall", 2.05],
    ]);
    expect(piecesOver(3).map(({ bottom, top }) => [bottom, top])).toStrictEqual([[0, 2.5]]);
  });
});

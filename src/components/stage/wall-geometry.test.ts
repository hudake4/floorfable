import { Color } from "three";
import type { BufferGeometry } from "three";
import { describe, expect, it } from "vitest";

import { buildPlan } from "../../lib/plan/build.ts";
import type { Wall } from "../../lib/plan/model.ts";
import { WALL_HEIGHT, wallPieces } from "../../lib/plan/walls.ts";
import { samplePlan } from "../../lib/sample.ts";
import { solidWalls } from "./wall-geometry.ts";

const describeParts = (parts: number[]) => parts.map((part) => part.toFixed(5)).join(" ");
const describeColor = (hex: string) => describeParts(new Color(hex).toArray());

function cornersOf(shape: BufferGeometry) {
  const position = shape.getAttribute("position");
  const normal = shape.getAttribute("normal");
  const color = shape.getAttribute("color");
  return Array.from({ length: position.count }, (_, corner) => {
    const facesUp = normal.getY(corner) > 0.9;
    const isAtWallHeight = Math.abs(position.getY(corner) - WALL_HEIGHT) < 1e-5;
    return {
      isCutTop: facesUp && isAtWallHeight,
      color: describeParts([color.getX(corner), color.getY(corner), color.getZ(corner)]),
    };
  });
}

describe("solidWalls", () => {
  const { walls, width, depth } = buildPlan(samplePlan);
  const shape = solidWalls(walls);
  const position = shape.getAttribute("position");

  it("joins every solid block, and no glass, into one shape drawn in one go", () => {
    const blocks = walls.flatMap((wall) => wallPieces(wall)).filter(({ material }) => material === "wall");

    expect(position.count).toBe(blocks.length * 24);
    expect(shape.groups).toHaveLength(0);
  });

  it("stands the walls on the floor, centred on the origin", () => {
    shape.computeBoundingBox();
    const outer = Math.max(...walls.map(({ thickness }) => thickness));
    const [x, z] = [(width + outer) / 2, (depth + outer) / 2];

    expect(shape.boundingBox?.max.x).toBeCloseTo(x, 2);
    expect(shape.boundingBox?.max.z).toBeCloseTo(z, 2);
    expect(shape.boundingBox?.min.x).toBeCloseTo(-x, 2);
    expect(shape.boundingBox?.min.z).toBeCloseTo(-z, 2);
    expect(shape.boundingBox?.min.y).toBeCloseTo(0, 5);
    expect(shape.boundingBox?.max.y).toBeCloseTo(WALL_HEIGHT, 5);
  });

  it("turns an angled wall the right way", () => {
    const wall: Wall = {
      start: { x: 0, z: 0 },
      end: { x: 3, z: 4 },
      length: 5,
      thickness: 0.2,
      exterior: false,
      extendStart: 0,
      extendEnd: 0,
      openings: [],
    };
    const corners = solidWalls([wall]).getAttribute("position");

    expect(corners.count).toBe(24);

    for (let corner = 0; corner < corners.count; corner++) {
      const along = (corners.getX(corner) * 3 + corners.getZ(corner) * 4) / 5;
      const across = (corners.getX(corner) * 4 - corners.getZ(corner) * 3) / 5;

      expect(Math.min(Math.abs(along), Math.abs(along - 5))).toBeCloseTo(0, 5);
      expect(Math.abs(across)).toBeCloseTo(0.1, 5);
    }
  });

  it("copes with no walls", () => {
    expect(solidWalls([]).getAttribute("position")).toBeUndefined();
  });

  it("darkens only the cut tops", () => {
    const corners = cornersOf(shape);
    const cutTops = corners.filter(({ isCutTop }) => isCutTop);
    const others = corners.filter(({ isCutTop }) => !isCutTop);

    expect(cutTops.length).toBeGreaterThan(0);
    expect(new Set(cutTops.map(({ color }) => color))).toStrictEqual(new Set([describeColor("#12302a")]));
    expect(new Set(others.map(({ color }) => color))).toStrictEqual(new Set([describeColor("#f4f6f1")]));
  });
});

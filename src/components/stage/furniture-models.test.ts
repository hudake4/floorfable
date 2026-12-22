import type { BufferGeometry } from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import gltf from "../../../public/furniture/models.json";
import { itemAt } from "../../lib/item-at.ts";
import { cornersOf, footprint } from "../../lib/plan/box.ts";
import { buildPlan } from "../../lib/plan/build.ts";
import { FURNITURE, FURNITURE_TYPES } from "../../lib/plan/furniture/catalog.ts";
import { furnish } from "../../lib/plan/furniture/furnish.ts";
import { boundsOf } from "../../lib/plan/geometry.ts";
import { samplePlan } from "../../lib/sample.ts";
import { furnitureShape, readModels } from "./furniture-models.ts";
import type { FurnitureModels } from "./furniture-models.ts";

const pieces = furnish(buildPlan(samplePlan));
let models: FurnitureModels = new Map();

const range = (count: number) => Array.from({ length: count }, (_, index) => index);

function boxOf(shape: BufferGeometry) {
  const position = shape.getAttribute("position");
  const corners = range(position.count);
  const heights = corners.map((corner) => position.getY(corner));
  return {
    ...boundsOf(corners.map((corner) => ({ x: position.getX(corner), z: position.getZ(corner) }))),
    lowest: Math.min(...heights),
    highest: Math.max(...heights),
  };
}

function modelOf(type: (typeof FURNITURE_TYPES)[number]): BufferGeometry {
  return itemAt(
    [models.get(type)].filter((model) => model !== undefined),
    0,
  );
}

function largestDifference(one: Record<string, number>, other: Record<string, number>): number {
  return Math.max(...Object.keys(other).map((key) => Math.abs((one[key] ?? Infinity) - (other[key] ?? 0))));
}

describe("furniture models", () => {
  beforeAll(async () => {
    vi.stubGlobal("ProgressEvent", Event);
    models = await readModels(JSON.stringify(gltf));
  });

  afterAll(() => vi.unstubAllGlobals());

  it.each(FURNITURE_TYPES)("has a %s of the size the layout counts on, standing on the floor", (type) => {
    const { width, depth, height } = FURNITURE[type];
    const wanted = {
      left: -width / 2,
      right: width / 2,
      top: -depth / 2,
      bottom: depth / 2,
      lowest: 0,
      highest: height,
    };

    expect(largestDifference(boxOf(modelOf(type)), wanted)).toBeLessThan(0.01);
  });

  it("has only faces that face somewhere", () => {
    const lengths = [...models.values()].flatMap((shape) => {
      const normal = shape.getAttribute("normal");
      return range(normal.count).map((corner) =>
        Math.hypot(normal.getX(corner), normal.getY(corner), normal.getZ(corner)),
      );
    });

    expect(lengths.length).toBeGreaterThan(0);
    expect(lengths.filter((length) => Math.abs(length - 1) > 0.005)).toStrictEqual([]);
  });

  it("puts each piece where the layout says", () => {
    const differences = pieces.flatMap((piece) => {
      const shown = boxOf(furnitureShape([piece], models));
      const wanted = boundsOf(cornersOf(footprint(piece)));
      return [
        Math.abs(shown.left - wanted.left) + Math.abs(shown.right - wanted.right),
        Math.abs(shown.top - wanted.top) + Math.abs(shown.bottom - wanted.bottom),
      ];
    });

    expect(Math.max(...differences)).toBeLessThan(0.02);
  });

  it("turns pieces the right way, so a bed turned a quarter left has its pillows towards -x", () => {
    const bed = itemAt(
      pieces.filter(({ type }) => type === "double-bed"),
      0,
    );
    const shape = furnitureShape([{ ...bed, at: { x: 0, z: 0 }, angle: Math.PI / 2 }], models);
    const position = shape.getAttribute("position");
    const pillows = range(position.count).filter((corner) => position.getY(corner) > 0.74);

    expect(pillows.length).toBeGreaterThan(0);
    expect(Math.max(...pillows.map((corner) => position.getX(corner)))).toBeLessThan(-0.8);
  });

  it("makes one shape of a whole home, and copes with none", () => {
    const corners = pieces.reduce((sum, { type }) => sum + modelOf(type).getAttribute("position").count, 0);

    expect(furnitureShape(pieces, models).getAttribute("position").count).toBe(corners);
    expect(furnitureShape([], models).hasAttribute("position")).toBe(false);
  });

  it("says which piece is missing from a file", async () => {
    const withoutSofa = { ...gltf, nodes: gltf.nodes.filter(({ name }) => name !== "sofa"), scenes: [{ nodes: [0] }] };

    await expect(readModels(JSON.stringify(withoutSofa))).rejects.toThrow("no sofa");
  });
});

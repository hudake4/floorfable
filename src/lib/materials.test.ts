import { describe, expect, it } from "vitest";

import { floorFor, SURFACES } from "./materials.ts";
import type { SurfaceName } from "./materials.ts";
import { roomKindSchema } from "./plan/schema.ts";

const kindsWith = (name: SurfaceName) => roomKindSchema.options.filter((kind) => floorFor(kind) === name);

describe("floorFor", () => {
  it("tiles the wet rooms, and puts oak in the rest of the home", () => {
    expect(kindsWith("tile")).toStrictEqual(["kitchen", "bathroom", "laundry"]);
    expect(kindsWith("concrete")).toStrictEqual(["garage"]);
    expect(kindsWith("paving")).toStrictEqual(["outdoor"]);
    expect(kindsWith("oak")).toStrictEqual(["living", "dining", "bedroom", "hallway", "closet", "office", "other"]);
  });
});

describe("SURFACES", () => {
  it.each([
    { name: "oak" as const, size: [1.7, 1.7 / 8] },
    { name: "tile" as const, size: [0.4, 0.4] },
    { name: "paving" as const, size: [0.2, 0.4] },
  ])("keeps the pieces of $name at a size you could buy", ({ name, size: [width, depth] }) => {
    const { meters, variety } = SURFACES[name];

    expect(variety).toMatchObject({ columns: meters / Number(width), rows: meters / Number(depth) });
  });
});

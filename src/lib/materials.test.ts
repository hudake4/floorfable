import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { floorFor, pictureUrl, ROOM_LIGHT_URL, SURFACES, type SurfaceName } from "./materials.ts";
import { ROOM_KINDS } from "./plan/schema.ts";

const names = Object.keys(SURFACES) as SurfaceName[];
const file = (url: string) => `public${url}`;

describe("floorFor", () => {
  it("gives every kind of room a floor", () => {
    for (const kind of ROOM_KINDS) expect(SURFACES[floorFor(kind)], kind).toBeDefined();
  });

  it("tiles the wet rooms, and puts oak in the rest of the home", () => {
    const kindsWith = (name: SurfaceName) => ROOM_KINDS.filter((kind) => floorFor(kind) === name);
    expect(kindsWith("tile")).toEqual(["kitchen", "bathroom", "laundry"]);
    expect(kindsWith("concrete")).toEqual(["garage"]);
    expect(kindsWith("paving")).toEqual(["outdoor"]);
    expect(kindsWith("oak")).toEqual(["living", "dining", "bedroom", "hallway", "closet", "office", "other"]);
  });
});

describe("SURFACES", () => {
  it("keeps boards, tiles and slabs at sizes you could buy", () => {
    const piece = (name: SurfaceName) => {
      const { meters, variety } = SURFACES[name];
      if (!variety || variety === "blend") throw new Error(`${name} has no pieces`);
      return [meters / variety.columns, meters / variety.rows];
    };
    expect(piece("oak")).toEqual([1.7, 1.7 / 8]);
    expect(piece("tile")).toEqual([0.4, 0.4]);
    expect(piece("paving")).toEqual([0.2, 0.4]);
  });

  it.each(names)("has the pictures for %s, with the average colour it says", async (name) => {
    expect(existsSync(file(pictureUrl(name, "normal")))).toBe(true);
    const { data, info } = await sharp(file(pictureUrl(name, "color"))).raw().toBuffer({ resolveWithObject: true });
    const sum = new THREE.Color(0, 0, 0);
    const pixel = new THREE.Color();
    let count = 0;
    for (let i = 0; i < data.length; i += info.channels * 7) {
      sum.add(pixel.setRGB(data[i]! / 255, data[i + 1]! / 255, data[i + 2]! / 255, THREE.SRGBColorSpace));
      count++;
    }
    const average = new THREE.Color(SURFACES[name].average);
    for (const c of ["r", "g", "b"] as const) expect(sum[c] / count).toBeCloseTo(average[c], 1.7);
  });

  it("lists where every scan came from", async () => {
    const sources = await readFile("public/materials/SOURCES.md", "utf8");
    for (const name of names) expect(sources).toContain(`https://polyhaven.com/a/${SURFACES[name].scan}`);
    expect(existsSync(file(ROOM_LIGHT_URL))).toBe(true);
  });
});

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";

import { Color } from "three";
import { describe, expect, it } from "vitest";

import { pictureUrl, ROOM_LIGHT_URL, SURFACE_NAMES, SURFACES } from "../../src/lib/materials.ts";
import { averageColor } from "./average-color.ts";

const fileFor = (url: string) => `public${url}`;

describe("public/materials", () => {
  it.each(SURFACE_NAMES)("has the pictures for %s, with the average colour it says", async (name) => {
    const measured = await averageColor(await readFile(fileFor(pictureUrl(name, "color"))));
    const stated = new Color(SURFACES[name].average);

    expect(existsSync(fileFor(pictureUrl(name, "normal")))).toBe(true);
    expect(measured.r).toBeCloseTo(stated.r, 1.7);
    expect(measured.g).toBeCloseTo(stated.g, 1.7);
    expect(measured.b).toBeCloseTo(stated.b, 1.7);
  });

  it("has the picture of a room", () => {
    expect(existsSync(fileFor(ROOM_LIGHT_URL))).toBe(true);
  });

  it.each(SURFACE_NAMES)("lists where the scan of %s came from", async (name) => {
    const sources = await readFile("public/materials/SOURCES.md", "utf8");

    expect(sources).toContain(`https://polyhaven.com/a/${SURFACES[name].scan}`);
  });
});

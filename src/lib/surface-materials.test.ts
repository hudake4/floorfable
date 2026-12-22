import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { SURFACES } from "./materials.ts";
import { makeSurfaceMaterials } from "./surface-materials.ts";

const picture = {} as TexImageSource;
const settle = () => new Promise((done) => setTimeout(done));
const oakPlain = new THREE.Color(SURFACES.oak.plain);

describe("makeSurfaceMaterials", () => {
  it("shares one material between rooms with the same floor", () => {
    const surfaces = makeSurfaceMaterials(["bedroom", "living", "kitchen"]);
    expect(surfaces.floor("bedroom")).toBe(surfaces.floor("living"));
    expect(surfaces.floor("kitchen")).not.toBe(surfaces.floor("living"));
  });

  it("asks for each picture once, and only for what the home has", async () => {
    const load = vi.fn(async (_url: string) => picture);
    makeSurfaceMaterials(["bedroom", "living", "bedroom"]).load(load, () => {});
    await settle();
    expect(load.mock.calls.map(([url]) => url).sort()).toEqual([
      "/materials/oak-color.webp",
      "/materials/oak-normal.webp",
      "/materials/plaster-color.webp",
      "/materials/plaster-normal.webp",
    ]);
  });

  it("starts plain, then shows each picture at true size and asks for a frame", async () => {
    const surfaces = makeSurfaceMaterials(["bedroom"]);
    const oak = surfaces.floor("bedroom");
    const shader = oak.version;
    expect(oak.color.equals(oakPlain)).toBe(true);

    const onArrival = vi.fn();
    surfaces.load(async () => picture, onArrival);
    await settle();
    expect(onArrival).toHaveBeenCalledTimes(4);
    expect(oak.map!.repeat.x * SURFACES.oak.meters).toBeCloseTo(1);
    expect(oak.map!.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(oak.normalMap!.colorSpace).toBe(THREE.NoColorSpace);
    // The tint and the picture's average together make the plain colour, so the brightness holds.
    expect(oak.color.clone().multiply(new THREE.Color(SURFACES.oak.average)).r).toBeCloseTo(oakPlain.r);
    expect(surfaces.walls.map).toBe(surfaces.ceiling.map);
    expect(oak.version).toBe(shader);
  });

  it("stays plain, without an error, if pictures can't be loaded", async () => {
    const surfaces = makeSurfaceMaterials(["bedroom"]);
    const before = surfaces.floor("bedroom").map;
    const onArrival = vi.fn();
    surfaces.load(() => Promise.reject(new Error("404")), onArrival);
    await settle();
    expect(surfaces.floor("bedroom").map).toBe(before);
    expect(surfaces.floor("bedroom").color.equals(oakPlain)).toBe(true);
    expect(onArrival).not.toHaveBeenCalled();
  });

  it("keeps bumps at true size when the colour is late or missing", async () => {
    const surfaces = makeSurfaceMaterials(["kitchen"]);
    surfaces.load((url) => (url.includes("-normal") ? Promise.resolve(picture) : Promise.reject(new Error("404"))), () => {});
    await settle();
    const tile = surfaces.floor("kitchen");
    // Both are drawn with the colour's scale, so the two must agree.
    expect(tile.normalMap!.image).toBe(picture);
    expect(tile.map!.repeat.x * SURFACES.tile.meters).toBeCloseTo(1);
    expect(tile.map!.repeat.equals(tile.normalMap!.repeat)).toBe(true);
  });

  it("ignores pictures that arrive after the home is gone, and disposes of everything", async () => {
    const surfaces = makeSurfaceMaterials(["bedroom"]);
    surfaces.load(async () => picture, () => {});
    await settle();
    const gone = vi.fn();
    const oak = surfaces.floor("bedroom");
    for (const made of [oak, oak.map!, oak.normalMap!, surfaces.walls, surfaces.walls.map!]) (made as THREE.Material).addEventListener("dispose", gone);
    surfaces.dispose();
    expect(gone).toHaveBeenCalledTimes(5);

    const late = makeSurfaceMaterials(["bedroom"]);
    const onArrival = vi.fn();
    late.load(async () => picture, onArrival)();
    await settle();
    expect(onArrival).not.toHaveBeenCalled();
  });
});

import { Color, NoColorSpace, SRGBColorSpace } from "three";
import type { MeshStandardMaterial, Texture } from "three";
import { describe, expect, it, vi } from "vitest";

import { SURFACES } from "../../lib/materials.ts";
import { makeSurfaceMaterials } from "./surface-materials.ts";
import type { LoadPicture } from "./surface-materials.ts";

const picture = { width: 1, height: 1, close: vi.fn<() => void>() } as const satisfies ImageBitmap;
const oakPlain = new Color(SURFACES.oak.plain);
const loadAny = vi.fn<LoadPicture>().mockResolvedValue(picture);
const failToLoad = vi.fn<LoadPicture>().mockRejectedValue(new Error("404"));
const loadBumpsOnly: LoadPicture = async (url) => (url.includes("-normal") ? loadAny(url) : failToLoad(url));

async function settle(): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<null>();
  setTimeout(() => resolve(null), 0);
  await promise;
}

function texturesOf({ map, normalMap }: MeshStandardMaterial): { map: Texture; normalMap: Texture } {
  if (!map || !normalMap) {
    throw new Error("Every surface has both textures from the start.");
  }
  return { map, normalMap };
}

describe("makeSurfaceMaterials", () => {
  it("shares one material between rooms with the same floor", () => {
    const surfaces = makeSurfaceMaterials(["bedroom", "living", "kitchen"]);

    expect(surfaces.floor("bedroom")).toBe(surfaces.floor("living"));
    expect(surfaces.floor("kitchen")).not.toBe(surfaces.floor("living"));
  });

  it("asks for each picture once, and only for what the home has", async () => {
    const load = vi.fn<LoadPicture>(loadAny);
    makeSurfaceMaterials(["bedroom", "living", "bedroom"]).load(load, vi.fn<() => void>());
    await settle();

    expect(load.mock.calls.map(([url]) => url).toSorted()).toStrictEqual([
      "/materials/oak-color.webp",
      "/materials/oak-normal.webp",
      "/materials/plaster-color.webp",
      "/materials/plaster-normal.webp",
    ]);
  });

  it("starts plain, then shows each picture at true size and asks for a frame", async () => {
    const surfaces = makeSurfaceMaterials(["bedroom"]);
    const oak = surfaces.floor("bedroom");
    const shaderVersion = oak.version;

    expect(oak.color.equals(oakPlain)).toBe(true);

    const onArrival = vi.fn<() => void>();
    surfaces.load(loadAny, onArrival);
    await settle();
    const { map, normalMap } = texturesOf(oak);

    expect(onArrival).toHaveBeenCalledTimes(4);
    expect(map.repeat.x * SURFACES.oak.meters).toBeCloseTo(1);
    expect([map.colorSpace, normalMap.colorSpace]).toStrictEqual([SRGBColorSpace, NoColorSpace]);
    expect(surfaces.walls.map).toBe(surfaces.ceiling.map);
    expect(oak.version).toBe(shaderVersion);
  });

  it("tints pictures so the home keeps its brightness when they arrive", async () => {
    const surfaces = makeSurfaceMaterials(["bedroom"]);
    surfaces.load(loadAny, vi.fn<() => void>());
    await settle();
    const seen = surfaces.floor("bedroom").color.clone().multiply(new Color(SURFACES.oak.average));

    expect(seen.r).toBeCloseTo(oakPlain.r);
    expect(seen.g).toBeCloseTo(oakPlain.g);
    expect(seen.b).toBeCloseTo(oakPlain.b);
  });

  it("stays plain, without an error, if pictures can't be loaded", async () => {
    const surfaces = makeSurfaceMaterials(["bedroom"]);
    const before = surfaces.floor("bedroom").map;
    const onArrival = vi.fn<() => void>();
    surfaces.load(failToLoad, onArrival);
    await settle();

    expect(surfaces.floor("bedroom").map).toBe(before);
    expect(surfaces.floor("bedroom").color.equals(oakPlain)).toBe(true);
    expect(onArrival).not.toHaveBeenCalled();
  });

  it("keeps bumps at true size when the colour is late or missing", async () => {
    const surfaces = makeSurfaceMaterials(["kitchen"]);
    surfaces.load(loadBumpsOnly, vi.fn<() => void>());
    await settle();
    const { map, normalMap } = texturesOf(surfaces.floor("kitchen"));

    expect(normalMap.image).toBe(picture);
    expect(map.repeat.x * SURFACES.tile.meters).toBeCloseTo(1);
    expect(map.repeat.equals(normalMap.repeat)).toBe(true);
  });

  it("disposes of everything it made", async () => {
    const surfaces = makeSurfaceMaterials(["bedroom"]);
    surfaces.load(loadAny, vi.fn<() => void>());
    await settle();
    const oak = surfaces.floor("bedroom");
    const onDispose = vi.fn<() => void>();
    for (const material of [oak, surfaces.walls]) {
      material.addEventListener("dispose", onDispose);
      texturesOf(material).map.addEventListener("dispose", onDispose);
      texturesOf(material).normalMap.addEventListener("dispose", onDispose);
    }
    surfaces.dispose();

    expect(onDispose).toHaveBeenCalledTimes(6);
  });

  it("ignores pictures that arrive after the home is gone", async () => {
    const onArrival = vi.fn<() => void>();
    const stop = makeSurfaceMaterials(["bedroom"]).load(loadAny, onArrival);
    stop();
    await settle();

    expect(onArrival).not.toHaveBeenCalled();
  });
});

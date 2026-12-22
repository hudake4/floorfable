import { ShaderLib } from "three";
import type { Material } from "three";
import { describe, expect, it } from "vitest";

import { SURFACES } from "../../../lib/materials.ts";
import { makeSurfaceMaterials } from "../surface-materials.ts";
import type { SurfaceMaterials } from "../surface-materials.ts";

type CompiledShader = {
  vertexShader: string;
  fragmentShader: string;
  uniforms: Record<string, unknown>;
  key: string;
};

const SHINY_KINDS = ["living", "kitchen", "garage"] as const;

function compile(material: Material): CompiledShader {
  const { vertexShader, fragmentShader } = ShaderLib.standard;
  const shader = { vertexShader, fragmentShader, uniforms: {} };
  Reflect.apply(material.onBeforeCompile.bind(material), null, [shader]);
  return { ...shader, key: material.customProgramCacheKey() + JSON.stringify(material.defines) };
}

function compileDull({ floor, walls, ceiling }: SurfaceMaterials): CompiledShader[] {
  return [floor("outdoor"), walls, ceiling].map((material) => compile(material));
}

describe("reflecting floors", () => {
  it.each(SHINY_KINDS)("share one picture of the room, in the %s too", (kind) => {
    const surfaces = makeSurfaceMaterials([...SHINY_KINDS]);
    surfaces.reflect(true);
    const { uniforms, fragmentShader } = compile(surfaces.floor(kind));

    expect(uniforms["roomPicture"]).toBe(surfaces.room.roomPicture);
    expect(fragmentShader).toContain("roomInFloor( geometryPosition");
    expect(fragmentShader).toContain("findSpots( vMapUv )");
  });

  it("reflect as much as their surface says", () => {
    const surfaces = makeSurfaceMaterials(["kitchen"]);
    surfaces.reflect(true);

    expect(surfaces.floor("kitchen").defines?.["REFLECTS"]).toBe(SURFACES.tile.reflects.toFixed(3));
  });

  it("leave paving and walls alone", () => {
    const surfaces = makeSurfaceMaterials(["living", "outdoor"]);
    const before = compileDull(surfaces);
    surfaces.reflect(true);

    expect(compileDull(surfaces)).toStrictEqual(before);
    expect(surfaces.canReflect).toBe(true);
    expect(makeSurfaceMaterials(["outdoor"]).canReflect).toBe(false);
  });

  it("go back to exactly the plain shader, and have three.js switch to it", () => {
    const surfaces = makeSurfaceMaterials(["living"]);
    const oak = surfaces.floor("living");
    const before = compile(oak);
    surfaces.reflect(true);

    expect(compile(oak).key).not.toBe(before.key);

    const { version } = oak;
    surfaces.reflect(false);

    expect(compile(oak)).toStrictEqual(before);
    expect(oak.version).toBeGreaterThan(version);
  });

  it("keep the same room in every shader, on or off, however often they're switched", () => {
    const surfaces = makeSurfaceMaterials([...SHINY_KINDS]);
    const { roomPicture, toRoomPicture, indoors } = surfaces.room;
    for (const isOn of [true, false, true, false]) {
      surfaces.reflect(isOn);
      for (const kind of SHINY_KINDS) {
        const { uniforms } = compile(surfaces.floor(kind));

        expect(uniforms["roomPicture"]).toBe(roomPicture);
        expect(uniforms["toRoomPicture"]).toBe(toRoomPicture);
        expect(uniforms["indoors"]).toBe(indoors);
      }
    }
  });

  it.each([true, false])("never share a shader between different floors, with reflections %s", (isOn) => {
    const surfaces = makeSurfaceMaterials([...SHINY_KINDS]);
    surfaces.reflect(isOn);
    const keys = SHINY_KINDS.map((kind) => compile(surfaces.floor(kind)).key);

    expect(new Set(keys).size).toBe(SHINY_KINDS.length);
  });
});

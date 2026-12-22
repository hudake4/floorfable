import { MeshStandardMaterial, ShaderLib } from "three";
import type { Material } from "three";
import { describe, expect, it, vi } from "vitest";

import { itemAt } from "../../lib/item-at.ts";
import { buildPlan } from "../../lib/plan/build.ts";
import type { Wall } from "../../lib/plan/model.ts";
import { drawnHeight, placesInWave, RISE_SECONDS, riseAt } from "../../lib/plan/rise.ts";
import { distanceToWall } from "../../lib/plan/walls.ts";
import { samplePlan } from "../../lib/sample.ts";
import { createRisenShadow, drawRisen, layFlat } from "./rising-walls.ts";
import { makeSurfaceMaterials } from "./surface-materials.ts";
import { solidWalls } from "./wall-geometry.ts";

type Shader = { vertexShader: string; fragmentShader: string };
type RisenWall = { wall: Wall; height: number };
type RisenCorner = { x: number; z: number; height: number };

function compile(material: Material, { vertexShader, fragmentShader }: Shader = ShaderLib.standard): Shader {
  const shader = { vertexShader, fragmentShader };
  Reflect.apply(material.onBeforeCompile.bind(material), null, [shader]);
  return shader;
}

function layOut(walls: Wall[]) {
  const solid = solidWalls(walls);
  const draw = layFlat(solid, walls);
  const position = solid.getAttribute("position");
  const risen = solid.getAttribute("risen");
  const findCorners = (): RisenCorner[] =>
    Array.from({ length: risen.count }, (_, corner) => ({
      x: position.getX(corner),
      z: position.getZ(corner),
      height: risen.getX(corner),
    }));
  return { draw, risen, position, findCorners };
}

function expectWalls(walls: Wall[], seconds: number): RisenWall[] {
  const places = placesInWave(walls);
  return walls.map((wall, index) => ({ wall, height: drawnHeight(riseAt(itemAt(places, index), seconds)) }));
}

function belongsTo({ wall, height }: RisenWall, corner: RisenCorner): boolean {
  return distanceToWall(corner, wall) < wall.thickness && Math.abs(height - corner.height) < 0.000001;
}

describe("layFlat", () => {
  const { walls } = buildPlan(samplePlan);

  it("starts flat, before anything has been drawn", () => {
    const { risen, position, findCorners } = layOut(walls);
    const heights = findCorners().map(({ height }) => height);

    expect(risen.count).toBe(position.count);
    expect(Math.min(...heights)).toBeCloseTo(drawnHeight(0));
    expect(Math.max(...heights)).toBeCloseTo(drawnHeight(0));
  });

  it("raises every block of a wall together, by that wall's place in the wave", () => {
    const { draw, findCorners } = layOut(walls);
    draw(0.9);
    const expected = expectWalls(walls, 0.9);
    const strays = findCorners().filter((corner) => !expected.some((wall) => belongsTo(wall, corner)));

    expect(new Set(expected.map(({ height }) => height)).size).toBeGreaterThan(3);
    expect(strays).toStrictEqual([]);
  });

  it("ends at exactly full height, then leaves the graphics card alone", () => {
    const { draw, risen, findCorners } = layOut(walls);
    draw(RISE_SECONDS);

    expect(findCorners().every(({ height }) => height === 1)).toBe(true);

    const isSentAgain = vi.spyOn(risen, "needsUpdate", "set");
    draw(RISE_SECONDS);

    expect(isSentAgain).not.toHaveBeenCalled();
  });

  it("copes with no walls", () => {
    expect(() => layFlat(solidWalls([]), [])(1)).not.toThrow();
  });
});

describe("drawRisen", () => {
  it("raises the walls and their shadow in the same way", () => {
    const shaders = [compile(makeSurfaceMaterials([]).walls), compile(createRisenShadow(), ShaderLib.depth)];
    for (const { vertexShader } of shaders) {
      expect(vertexShader).toContain("attribute float risen;");
      expect(vertexShader).toContain("#include <begin_vertex>\ntransformed.y *= risen;");
    }
  });

  it("keeps what the material already did to its shader", () => {
    const plain = new MeshStandardMaterial();
    plain.onBeforeCompile = (shader) => {
      shader.fragmentShader += "earlier change";
    };
    drawRisen(plain);
    const { vertexShader, fragmentShader } = compile(plain);

    expect(fragmentShader).toContain("earlier change");
    expect(vertexShader).toContain("risen");
  });

  it("never shares a shader with a material that does something else", () => {
    const [plain, first, second] = [new MeshStandardMaterial(), new MeshStandardMaterial(), new MeshStandardMaterial()];
    first.onBeforeCompile = (shader) => {
      shader.fragmentShader += "first";
    };
    second.onBeforeCompile = (shader) => {
      shader.fragmentShader += "second";
    };
    const keys = [plain, first, second].flatMap((material) => {
      const before = material.customProgramCacheKey();
      drawRisen(material);
      return [before, material.customProgramCacheKey()];
    });

    expect(new Set(keys).size).toBe(6);
  });
});

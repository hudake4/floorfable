import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { buildPlan, distanceToWall } from "./plan/build.ts";
import { drawnHeight, placesInWave, riseAt, RISE_SECONDS } from "./plan/rise.ts";
import { solidWalls } from "./plan/wall-geometry.ts";
import { drawRisen, layFlat, risenShadow } from "./rising-walls.ts";
import { samplePlan } from "./sample.ts";
import { makeSurfaceMaterials } from "./surface-materials.ts";

/** What three.js would hand the graphics card for a material. */
function compile(material: THREE.Material, { vertexShader, fragmentShader } = THREE.ShaderLib.standard) {
  const shader = { vertexShader, fragmentShader, uniforms: {} };
  material.onBeforeCompile(shader as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
  return shader;
}

describe("layFlat", () => {
  const { walls } = buildPlan(samplePlan);
  const solid = solidWalls(walls);
  const draw = layFlat(solid, walls);
  const risen = solid.getAttribute("risen") as THREE.BufferAttribute;
  const position = solid.getAttribute("position");

  it("starts flat, before anything has been drawn", () => {
    expect(risen.count).toBe(position.count);
    for (const height of risen.array) expect(height).toBeCloseTo(drawnHeight(0));
  });

  it("raises every block of a wall together, by that wall's place in the wave", () => {
    draw(0.9);
    const expected = placesInWave(walls).map((place) => drawnHeight(riseAt(place, 0.9)));
    expect(new Set(expected).size).toBeGreaterThan(3);
    for (let i = 0; i < risen.count; i++) {
      const at = { x: position.getX(i), z: position.getZ(i) };
      const own = expected.filter((_, w) => distanceToWall(at, walls[w]!) < walls[w]!.thickness);
      expect(own.some((height) => Math.abs(height - risen.getX(i)) < 1e-6)).toBe(true);
    }
  });

  it("ends at exactly full height, then leaves the graphics card alone", () => {
    draw(RISE_SECONDS);
    expect(risen.array.every((height) => height === 1)).toBe(true);
    const sent = risen.version;
    draw(RISE_SECONDS);
    expect(risen.version).toBe(sent);
  });

  it("copes with no walls", () => {
    expect(() => layFlat(solidWalls([]), [])(1)).not.toThrow();
  });
});

describe("drawRisen", () => {
  it("raises the walls and their shadow in the same way", () => {
    for (const { vertexShader } of [compile(makeSurfaceMaterials([]).walls), compile(risenShadow(), THREE.ShaderLib.depth)]) {
      expect(vertexShader).toContain("attribute float risen;");
      expect(vertexShader).toContain("#include <begin_vertex>\ntransformed.y *= risen;");
    }
  });

  it("keeps what the material already did to its shader", () => {
    const [plain, own] = [new THREE.MeshStandardMaterial(), vi.fn((shader: { fragmentShader: string }) => void (shader.fragmentShader += "// mine"))];
    plain.onBeforeCompile = own;
    const { vertexShader, fragmentShader } = compile(drawRisen(plain));
    expect(own).toHaveBeenCalledOnce();
    expect(fragmentShader).toContain("// mine");
    expect(vertexShader).toContain("risen");
  });

  it("never shares a shader with a material that does something else", () => {
    const [plain, first, second] = [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial()];
    first.onBeforeCompile = () => "first";
    second.onBeforeCompile = () => "second";
    const keys = [plain, first, second].flatMap((material) => [material.customProgramCacheKey(), drawRisen(material).customProgramCacheKey()]);
    expect(new Set(keys).size).toBe(6);
  });
});

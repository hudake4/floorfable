import * as THREE from "three";
import { wallPieces, type Wall } from "./plan/build.ts";
import { drawnHeight, placesInWave, riseAt } from "./plan/rise.ts";

/**
 * Makes a material draw its shape with every corner's height multiplied by the shape's `risen`.
 * Only heights change, so upright sides stay upright, flat tops stay flat and their normals stay right.
 */
export function drawRisen<M extends THREE.Material>(material: M): M {
  const [before, key] = [material.onBeforeCompile, material.customProgramCacheKey()];
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float risen;")
      .replace("#include <uv_vertex>", `#include <uv_vertex>\n${KEEP_TEXTURE_STILL}`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed.y *= risen;");
  };
  // three.js tells shaders apart by the text of onBeforeCompile, which would now be the same whatever came before.
  material.customProgramCacheKey = () => `${key} risen`;
  return material;
}

/** Sides carry their height as their texture position. It has to shrink with them, or the texture would stretch as they rise. */
const KEEP_TEXTURE_STILL = /* glsl */ `
vec3 risenUv = vec3( uv.x, abs( normal.y ) > 0.5 ? uv.y : uv.y * risen, 1.0 );
#ifdef USE_MAP
  vMapUv = ( mapTransform * risenUv ).xy;
#endif
#ifdef USE_NORMALMAP
  vNormalMapUv = ( normalMapTransform * risenUv ).xy;
#endif
`;

/** Draws the walls' shadow at the height they're drawn. */
export const risenShadow = () => drawRisen(new THREE.MeshDepthMaterial());

/** Lays the walls made by `solidWalls` flat, and returns a way to draw them as they are at any moment of the rise. */
export function layFlat(solid: THREE.BufferGeometry, walls: Wall[]): (seconds: number) => void {
  const places = placesInWave(walls);
  const blocks = walls.map((wall) => wallPieces(wall).filter((p) => p.material === "wall").length);
  const corners = solid.getAttribute("position")?.count ?? 0;
  const cornersPerBlock = corners / blocks.reduce((sum, count) => sum + count, 0);
  const risen = new THREE.BufferAttribute(new Float32Array(corners).fill(drawnHeight(0)), 1).setUsage(THREE.DynamicDrawUsage);
  solid.setAttribute("risen", risen);

  let drawn = 0;
  return (seconds) => {
    if (seconds === drawn) return;
    drawn = seconds;
    let at = 0;
    places.forEach((place, i) => {
      const end = at + blocks[i]! * cornersPerBlock;
      risen.array.fill(drawnHeight(riseAt(place, seconds)), at, end);
      at = end;
    });
    risen.needsUpdate = true;
  };
}

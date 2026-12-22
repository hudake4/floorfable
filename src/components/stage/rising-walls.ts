import { BufferAttribute, DynamicDrawUsage, MeshDepthMaterial } from "three";
import type { BufferGeometry, Material } from "three";

import { itemAt } from "../../lib/item-at.ts";
import type { Wall } from "../../lib/plan/model.ts";
import { drawnHeight, placesInWave, riseAt } from "../../lib/plan/rise.ts";
import { wallPieces } from "../../lib/plan/walls.ts";

export type DrawRise = (seconds: number) => void;

const KEEP_TEXTURE_STILL = `
vec3 risenUv = vec3( uv.x, abs( normal.y ) > 0.5 ? uv.y : uv.y * risen, 1.0 );
#ifdef USE_MAP
  vMapUv = ( mapTransform * risenUv ).xy;
#endif
#ifdef USE_NORMALMAP
  vNormalMapUv = ( normalMapTransform * risenUv ).xy;
#endif
`;

export function drawRisen(material: Material): void {
  const changeShaderFirst = material.onBeforeCompile.bind(material);
  const earlierKey = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    changeShaderFirst(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float risen;")
      .replace("#include <uv_vertex>", `#include <uv_vertex>\n${KEEP_TEXTURE_STILL}`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed.y *= risen;");
  };
  material.customProgramCacheKey = () => `${earlierKey} risen`;
}

export function createRisenShadow(): MeshDepthMaterial {
  const shadow = new MeshDepthMaterial();
  drawRisen(shadow);
  return shadow;
}

export function layFlat(solid: BufferGeometry, walls: Wall[]): DrawRise {
  const places = placesInWave(walls);
  const cornersPerWall = countCornersPerWall(solid, walls);
  const heights = new Float32Array(countCorners(solid)).fill(drawnHeight(0));
  const risen = new BufferAttribute(heights, 1).setUsage(DynamicDrawUsage);
  solid.setAttribute("risen", risen);

  let drawn = 0;
  return (seconds) => {
    if (seconds === drawn) {
      return;
    }
    drawn = seconds;
    let start = 0;
    for (const [index, place] of places.entries()) {
      const end = start + itemAt(cornersPerWall, index);
      heights.fill(drawnHeight(riseAt(place, seconds)), start, end);
      start = end;
    }
    risen.needsUpdate = true;
  };
}

function countCornersPerWall(solid: BufferGeometry, walls: Wall[]): number[] {
  const blocks = walls.map((wall) => wallPieces(wall).filter(({ material }) => material === "wall").length);
  const allBlocks = blocks.reduce((sum, count) => sum + count, 0);
  return blocks.map((count) => (count * countCorners(solid)) / allBlocks);
}

function countCorners({ attributes }: BufferGeometry): number {
  return attributes["position"]?.count ?? 0;
}

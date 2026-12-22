import { BatchedMesh, Box3, BufferGeometry, InstancedMesh, SkinnedMesh } from "three";
import type { Object3D, Scene } from "three";

const HIGHEST = 0.001;
const NO_LAYERS = 0;
const bounds = new Box3();

export function liesUnderfoot(thing: Object3D): boolean {
  if (!hasShape(thing) || isPlacedElsewhere(thing)) {
    return false;
  }
  bounds.copy(findBounds(thing.geometry));
  return !bounds.isEmpty() && bounds.applyMatrix4(thing.matrixWorld).max.y < HIGHEST;
}

export function drawWithoutGround(scene: Scene, draw: () => void): void {
  const hidden: { thing: Object3D; mask: number }[] = [];
  scene.traverseVisible((thing) => {
    if (liesUnderfoot(thing)) {
      hidden.push({ thing, mask: thing.layers.mask });
    }
  });
  try {
    for (const { thing } of hidden) {
      thing.layers.mask = NO_LAYERS;
    }
    draw();
  } finally {
    for (const { thing, mask } of hidden) {
      thing.layers.mask = mask;
    }
  }
}

function hasShape(thing: Object3D): thing is Object3D & { geometry: BufferGeometry } {
  return "geometry" in thing && thing.geometry instanceof BufferGeometry;
}

function isPlacedElsewhere(thing: Object3D): boolean {
  return thing instanceof InstancedMesh || thing instanceof BatchedMesh || thing instanceof SkinnedMesh;
}

function findBounds(geometry: BufferGeometry): Box3 {
  if (!geometry.boundingBox) {
    geometry.computeBoundingBox();
  }
  return geometry.boundingBox ?? new Box3();
}

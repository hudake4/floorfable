import { PerspectiveCamera } from "three";
import type { Camera } from "three";

export function asPerspective(camera: Camera): PerspectiveCamera {
  if (!(camera instanceof PerspectiveCamera)) {
    throw new TypeError("The 3D view needs a camera with perspective.");
  }
  return camera;
}

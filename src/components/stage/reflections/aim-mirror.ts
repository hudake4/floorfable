import { Matrix4, Vector4 } from "three";
import type { Camera, PerspectiveCamera } from "three";

const CUT_HEIGHT = -0.005;
const MARGIN = 1.15;
const FLIP_UP = new Matrix4().makeScale(1, -1, 1);
const TO_UNIT = new Matrix4().makeScale(0.5, 0.5, 0.5).setPosition(0.5, 0.5, 0.5);

export function aimMirror(mirror: PerspectiveCamera, camera: Camera, toPicture: Matrix4): void {
  mirror.matrixWorld.multiplyMatrices(FLIP_UP, camera.matrixWorld).multiply(FLIP_UP);
  mirror.matrixWorldInverse.copy(mirror.matrixWorld).invert();
  const lens = mirror.projectionMatrix.copy(camera.projectionMatrix);
  lens.elements[0] /= MARGIN;
  lens.elements[5] /= MARGIN;
  toPicture.multiplyMatrices(TO_UNIT, lens).multiply(mirror.matrixWorldInverse).multiply(camera.matrixWorld);
  cutAtFloor(lens, mirror.matrixWorld);
  mirror.projectionMatrixInverse.copy(lens).invert();
}

function cutAtFloor({ elements }: Matrix4, place: Matrix4): void {
  const cut = new Vector4(0, 1, 0, -CUT_HEIGHT).applyMatrix4(place.clone().transpose());
  const farCorner = new Vector4(
    (Math.sign(cut.x) + elements[8]) / elements[0],
    (Math.sign(cut.y) + elements[9]) / elements[5],
    -1,
    (1 + elements[10]) / elements[14],
  );
  cut.multiplyScalar(2 / cut.dot(farCorner));
  elements[2] = cut.x;
  elements[6] = cut.y;
  elements[10] = cut.z + 1;
  elements[14] = cut.w;
}

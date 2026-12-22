import { MathUtils, Matrix4 } from "three";

export function skyFrame(facing: number): Matrix4 {
  return new Matrix4().makeRotationY(-MathUtils.degToRad(facing));
}

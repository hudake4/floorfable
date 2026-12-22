import { Quaternion, Vector3 } from "three";
import type { Object3D } from "three";

const SMALLEST_MOVE = 1e-6;

export class CameraPlace {
  private readonly position = new Vector3(Infinity, Infinity, Infinity);
  private readonly quaternion = new Quaternion();

  follow({ position, quaternion }: Pick<Object3D, "position" | "quaternion">): boolean {
    const turn = 8 * (1 - Math.abs(this.quaternion.dot(quaternion)));
    if (this.position.distanceToSquared(position) <= SMALLEST_MOVE && turn <= SMALLEST_MOVE) {
      return false;
    }
    this.position.copy(position);
    this.quaternion.copy(quaternion);
    return true;
  }
}

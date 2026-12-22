import {
  DepthTexture,
  HalfFloatType,
  LinearMipmapLinearFilter,
  Matrix4,
  PerspectiveCamera,
  Uniform,
  UnsignedIntType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
} from "three";
import type { Camera, Scene, WebGLRenderer } from "three";

import { ratioWhileMoving } from "../../../lib/pixel-budget.ts";
import { createPictureStep, halfSize } from "../effects/picture-step.ts";
import { aimMirror } from "./aim-mirror.ts";
import type { RoomInFloor } from "./room-in-floor.ts";
import { SOFTEN } from "./soften-shader.ts";
import { drawWithoutGround } from "./underfoot.ts";

const LOWEST_EYE = 0.01;

export class RoomReflection {
  private readonly room: RoomInFloor;
  private readonly mirror = new PerspectiveCamera();
  private readonly size = new Vector2();
  private readonly eye = new Vector3();
  private readonly fromPicture = new Uniform(new Matrix4());
  private readonly eyeHeight = new Uniform(1);
  private readonly sharp = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    depthTexture: new DepthTexture(1, 1, UnsignedIntType),
  });
  private readonly soft = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
  });
  private readonly soften;

  constructor(room: RoomInFloor) {
    this.room = room;
    this.mirror.matrixAutoUpdate = false;
    this.mirror.matrixWorldAutoUpdate = false;
    const { fromPicture, eyeHeight } = this;
    const { pass, depth } = createPictureStep(SOFTEN, { fromPicture, eyeHeight, indoors: room.indoors });
    depth.value = this.sharp.depthTexture;
    this.soften = pass;
  }

  show(): void {
    this.room.roomPicture.value = this.soft.texture;
  }

  draw(renderer: WebGLRenderer, scene: Scene, camera: Camera, indoors: number): void {
    camera.updateMatrixWorld();
    const { y: eyeHeight } = this.eye.setFromMatrixPosition(camera.matrixWorld);
    if (eyeHeight <= LOWEST_EYE) {
      return;
    }
    const { mirror, room } = this;
    aimMirror(mirror, camera, room.toRoomPicture.value);
    this.fromPicture.value.multiplyMatrices(mirror.matrixWorld, mirror.projectionMatrixInverse);
    this.eyeHeight.value = eyeHeight;
    room.indoors.value = indoors;
    this.fitTo(renderer);
    scene.updateMatrixWorld();
    drawWithoutGround(scene, () => this.takePicture(renderer, scene));
  }

  dispose(): void {
    this.room.roomPicture.value = null;
    this.sharp.dispose();
    this.soft.dispose();
    this.soften.dispose();
  }

  private fitTo(renderer: WebGLRenderer): void {
    const { width, height } = renderer.getSize(this.size);
    const ratio = ratioWhileMoving({ width, height }, renderer.getPixelRatio());
    this.sharp.setSize(halfSize(width * ratio), halfSize(height * ratio));
    this.soft.setSize(halfSize(width * ratio), halfSize(height * ratio));
  }

  private takePicture(renderer: WebGLRenderer, scene: Scene): void {
    const target = renderer.getRenderTarget();
    const { autoClear } = renderer;
    try {
      renderer.autoClear = true;
      renderer.setRenderTarget(this.sharp);
      renderer.render(scene, this.mirror);
      this.soften.render(renderer, this.sharp, this.soft);
    } finally {
      renderer.autoClear = autoClear;
      renderer.setRenderTarget(target);
    }
  }
}

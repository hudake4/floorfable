import { EffectPass, ToneMappingEffect, ToneMappingMode } from "postprocessing";
import { HalfFloatType, RGBAFormat, RGBFormat, UnsignedInt101111Type, Vector2, WebGLRenderTarget } from "three";
import type { Camera, RenderTargetOptions, Scene, WebGLRenderer } from "three";

import { ratioWhileMoving } from "../../../lib/pixel-budget.ts";
import { CornerOfPicture } from "./corner-of-picture.ts";
import { FilmColor } from "./film-color.ts";

const LARGEST_STEP = 1;

export class PlainPicture {
  private readonly renderer: WebGLRenderer;
  private readonly size = new Vector2();
  private readonly used = new CornerOfPicture();
  private readonly finish: EffectPass;
  private readonly target: WebGLRenderTarget;

  constructor(renderer: WebGLRenderer, camera: Camera) {
    this.renderer = renderer;
    this.target = new WebGLRenderTarget(1, 1, { ...lightestColors(renderer), samples: 4 });
    const film = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
    this.finish = new EffectPass(camera, this.used, film, new FilmColor());
    this.finish.renderToScreen = true;
    this.finish.initialize(renderer, false, this.target.texture.type);
  }

  draw(scene: Scene, camera: Camera, step: number): void {
    const { renderer, target, finish } = this;
    this.useCornerFor(step);
    const { autoClear } = renderer;
    renderer.autoClear = true;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.autoClear = autoClear;
    finish.render(renderer, target, target, 0);
  }

  dispose(): void {
    this.target.dispose();
    this.finish.dispose();
  }

  private useCornerFor(step: number): void {
    const { renderer, target } = this;
    const { width, height } = renderer.getSize(this.size);
    const sharpest = renderer.getPixelRatio();
    const largest = ratioWhileMoving({ width, height }, sharpest, LARGEST_STEP);
    const ratio = ratioWhileMoving({ width, height }, sharpest, step);
    const full = [Math.floor(width * largest), Math.floor(height * largest)] as const;
    const corner = [Math.floor(width * ratio), Math.floor(height * ratio)] as const;
    target.setSize(...full);
    this.finish.setSize(...full);
    target.viewport.set(0, 0, ...corner);
    target.scissor.set(0, 0, ...corner);
    target.scissorTest = true;
    this.used.corner.set(corner[0] / full[0], corner[1] / full[1]);
  }
}

function lightestColors({ extensions }: WebGLRenderer): Pick<RenderTargetOptions, "format" | "type"> {
  return extensions.has("EXT_color_buffer_float")
    ? { format: RGBFormat, type: UnsignedInt101111Type }
    : { format: RGBAFormat, type: HalfFloatType };
}

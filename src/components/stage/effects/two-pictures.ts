import { EffectComposer } from "postprocessing";
import { Vector2, WebGLRenderTarget } from "three";

import { ratioWhileMoving } from "../../../lib/pixel-budget.ts";

const view = new Vector2();

export function drawOnlyWhen(composer: EffectComposer, isWanted: () => boolean): void {
  composer.render = (delta) => {
    if (isWanted()) {
      EffectComposer.prototype.render.call(composer, delta);
    }
  };
}

export function shrink(composer: EffectComposer): void {
  composer.setSize = () => fitToBudget(composer);
  composer.addPass = (pass, index) => {
    EffectComposer.prototype.addPass.call(composer, pass, index);
    fitToBudget(composer);
  };
}

function fitToBudget(composer: EffectComposer): void {
  const renderer = composer.getRenderer();
  const { width, height } = renderer.getSize(view);
  const ratio = ratioWhileMoving({ width, height }, renderer.getPixelRatio());
  const size = [Math.floor(width * ratio), Math.floor(height * ratio)] as const;
  for (const part of [composer.inputBuffer, composer.outputBuffer, ...composer.passes]) {
    part.setSize(...size);
  }
  findDepthCopy(composer)?.setSize(...size);
}

function findDepthCopy(composer: EffectComposer): WebGLRenderTarget | null {
  const copy: unknown = Reflect.get(composer, "depthRenderTarget");
  return copy instanceof WebGLRenderTarget ? copy : null;
}

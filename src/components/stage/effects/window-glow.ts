import { BlendFunction, Effect, EffectAttribute, MipmapBlurPass } from "postprocessing";
import { HalfFloatType, Uniform, WebGLRenderTarget } from "three";
import type { Texture, WebGLRenderer } from "three";

import { createPictureStep, halfSize } from "./picture-step.ts";

const PICK_BRIGHT_WINDOWS = `
void main() {
  vec4 color = texture2D( inputBuffer, vUv );
  float brightness = dot( color.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
  bool isSky = texture2D( depthBuffer, vUv ).r == 1.0;
  float glow = isSky ? smoothstep( 0.2, 0.5, brightness ) : smoothstep( 1.1, 2.0, brightness );
  float glass = 1.0 - color.a;
  gl_FragColor = vec4( color.rgb * glass * glow, 1.0 );
}
`;

const ADD_GLOW = `
uniform mediump sampler2D glow;
void mainImage( const in vec4 inputColor, const in vec2 uv, out vec4 outputColor ) {
  outputColor = vec4( inputColor.rgb + texture2D( glow, uv ).rgb * 0.8, inputColor.a );
}
`;

export class WindowGlow extends Effect {
  private readonly bright = new WebGLRenderTarget(1, 1, { depthBuffer: false, type: HalfFloatType });
  private readonly blur = new MipmapBlurPass();
  private readonly pick;
  private readonly depth;

  constructor() {
    super("WindowGlow", ADD_GLOW, { attributes: EffectAttribute.DEPTH, blendFunction: BlendFunction.SRC });
    const { pass, depth } = createPictureStep(PICK_BRIGHT_WINDOWS);
    this.pick = pass;
    this.depth = depth;
    this.blur.levels = 7;
    this.blur.radius = 0.85;
    this.uniforms.set("glow", new Uniform(this.blur.texture));
  }

  override setDepthTexture(depth: Texture): void {
    this.depth.value = depth;
  }

  override update(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget): void {
    this.pick.render(renderer, inputBuffer, this.bright);
    this.blur.render(renderer, this.bright, null);
  }

  override setSize(width: number, height: number): void {
    this.bright.setSize(halfSize(width), halfSize(height));
    this.blur.setSize(halfSize(width), halfSize(height));
  }

  override initialize(renderer: WebGLRenderer, alpha: boolean, frameBufferType: number): void {
    this.blur.initialize(renderer, alpha, frameBufferType);
  }
}

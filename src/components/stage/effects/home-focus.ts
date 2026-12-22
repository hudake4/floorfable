import { BlendFunction, Effect, EffectAttribute } from "postprocessing";
import { MathUtils, Uniform, Vector2, Vector3, WebGLRenderTarget } from "three";
import type { PerspectiveCamera, Texture, WebGLRenderer } from "three";

import { createPictureStep, halfSize } from "./picture-step.ts";

const MEASURE_BLUR = `
uniform vec2 view;
uniform vec2 range;
uniform vec3 focus;

float blurAt( vec2 uv ) {
  float ahead = range.x * range.y / ( range.y - texture2D( depthBuffer, uv ).r * ( range.y - range.x ) );
  float away = ahead * length( vec3( ( uv * 2.0 - 1.0 ) * view, 1.0 ) );
  return smoothstep( 0.0, focus.z, max( focus.x - away, away - focus.y ) );
}

void main() {
  vec2 near = 1.5 / vec2( textureSize( depthBuffer, 0 ) );
  float amount = blurAt( vUv );
  for ( int x = -1; x <= 1; x += 2 ) {
    for ( int y = -1; y <= 1; y += 2 ) {
      amount = min( amount, blurAt( vUv + vec2( x, y ) * near ) );
    }
  }
  gl_FragColor = vec4( amount );
}
`;

const BLUR_SURROUNDINGS = `
uniform sampler2D amount;
void mainImage( const in vec4 inputColor, const in vec2 uv, out vec4 outputColor ) {
  vec3 sum = inputColor.rgb;
  float blur = texture2D( amount, uv ).r;
  if ( blur > 0.0 ) {
    float total = 1.0;
    for ( int i = 1; i <= 24; i++ ) {
      float turn = float( i ) * 2.399963;
      vec2 at = uv + vec2( cos( turn ), sin( turn ) * aspect ) * sqrt( float( i ) / 24.0 ) * blur * 0.003;
      float share = texture2D( amount, at ).r;
      sum += texture2D( inputBuffer, at ).rgb * share;
      total += share;
    }
    sum /= total;
  }
  outputColor = vec4( sum, inputColor.a );
}
`;

export class HomeFocus extends Effect {
  private readonly lens: PerspectiveCamera;
  private readonly homeRadius: number;
  private readonly amount = new WebGLRenderTarget(1, 1, { depthBuffer: false });
  private readonly view = new Vector2();
  private readonly range = new Vector2();
  private readonly focus = new Vector3();
  private readonly measure;
  private readonly depth;

  constructor(lens: PerspectiveCamera, homeRadius: number) {
    super("HomeFocus", BLUR_SURROUNDINGS, {
      attributes: EffectAttribute.DEPTH + EffectAttribute.CONVOLUTION,
      blendFunction: BlendFunction.SRC,
    });
    this.lens = lens;
    this.homeRadius = homeRadius;
    const { pass, depth } = createPictureStep(MEASURE_BLUR, {
      view: new Uniform(this.view),
      range: new Uniform(this.range),
      focus: new Uniform(this.focus),
    });
    this.measure = pass;
    this.depth = depth;
    this.uniforms.set("amount", new Uniform(this.amount.texture));
  }

  override setDepthTexture(depth: Texture): void {
    this.depth.value = depth;
  }

  override update(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget): void {
    const { lens, homeRadius } = this;
    const halfHeight = Math.tan(MathUtils.degToRad(lens.fov) / 2);
    const away = lens.position.length();
    this.view.set(halfHeight * lens.aspect, halfHeight);
    this.range.set(lens.near, lens.far);
    this.focus.set(away - homeRadius, away + homeRadius, homeRadius * 3);
    this.measure.render(renderer, inputBuffer, this.amount);
  }

  override setSize(width: number, height: number): void {
    this.amount.setSize(halfSize(width), halfSize(height));
  }
}

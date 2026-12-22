import { BlendFunction, Effect, EffectAttribute, MipmapBlurPass, ShaderPass } from "postprocessing";
import * as THREE from "three";

/**
 * Window glass gets these. A white wall can be brighter than the sky outside, so brightness alone can't
 * pick out the windows. Glass leaves a mark instead: it clears the picture's opacity, which nothing else
 * uses, and only what is seen through that mark may glow. Leaving out depth lets corner shadows and focus
 * work on what's behind the glass, so the panes themselves never look smudged.
 */
export const GLASS = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.ZeroFactor,
} as const;

/** A step that works something out from the whole picture and its depth, before the effect itself is drawn. */
function firstStep(fragmentShader: string, uniforms: Record<string, unknown> = {}) {
  const all = { inputBuffer: null, depthBuffer: null, ...uniforms };
  return new ShaderPass(
    new THREE.ShaderMaterial({
      uniforms: Object.fromEntries(Object.entries(all).map(([name, value]) => [name, { value }])),
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      vertexShader: "varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }",
      fragmentShader: `uniform sampler2D inputBuffer; uniform highp sampler2D depthBuffer; varying vec2 vUv; ${fragmentShader}`,
    }),
  );
}

const uniformsOf = (step: ShaderPass) => (step.fullscreenMaterial as THREE.ShaderMaterial).uniforms;
/** These steps end up blurred, so half the picture's size is plenty. */
const half = (size: number) => Math.ceil(size / 2);

/** Light spilling from windows with daylight behind them: a bright sky, or anything in full sun. */
export class WindowGlow extends Effect {
  private bright = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, type: THREE.HalfFloatType });
  private pick = firstStep(`
    void main() {
      vec4 color = texture2D(inputBuffer, vUv);
      float brightness = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
      // Nothing is drawn as far off as the sky. A white wall in even light stays below the second limit.
      bool sky = texture2D(depthBuffer, vUv).r == 1.0;
      float glow = sky ? smoothstep(0.2, 0.5, brightness) : smoothstep(1.1, 2.0, brightness);
      gl_FragColor = vec4(color.rgb * (1.0 - color.a) * glow, 1.0);
    }`);
  private blur = new MipmapBlurPass();

  constructor() {
    super(
      "WindowGlow",
      `uniform mediump sampler2D glow;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        outputColor = vec4(inputColor.rgb + texture2D(glow, uv).rgb * 0.8, inputColor.a);
      }`,
      { attributes: EffectAttribute.DEPTH, blendFunction: BlendFunction.SRC, uniforms: new Map([["glow", new THREE.Uniform(null)]]) },
    );
    this.blur.levels = 7;
    this.blur.radius = 0.85;
    (this.uniforms.get("glow") as THREE.Uniform).value = this.blur.texture;
  }

  override setDepthTexture(depth: THREE.Texture) {
    uniformsOf(this.pick).depthBuffer!.value = depth;
  }

  override update(renderer: THREE.WebGLRenderer, inputBuffer: THREE.WebGLRenderTarget) {
    this.pick.render(renderer, inputBuffer, this.bright);
    this.blur.render(renderer, this.bright, null!);
  }

  override setSize(width: number, height: number) {
    this.bright.setSize(half(width), half(height));
    this.blur.setSize(half(width), half(height));
  }

  override initialize(renderer: THREE.WebGLRenderer, alpha: boolean, frameBufferType: number) {
    this.blur.initialize(renderer, alpha, frameBufferType);
  }
}

/** Blurs what is nearer or further than the home, a little. The home stands on the origin and reaches `radius` metres from it. */
export class HomeFocus extends Effect {
  private amount = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private measure = firstStep(
    `uniform vec2 view; uniform vec2 range; uniform vec3 focus;
    float blurAt(vec2 uv) {
      float ahead = range.x * range.y / (range.y - texture2D(depthBuffer, uv).r * (range.y - range.x));
      float away = ahead * length(vec3((uv * 2.0 - 1.0) * view, 1.0));
      return smoothstep(0.0, focus.z, max(focus.x - away, away - focus.y));
    }
    void main() {
      // Taking the least of a few neighbours keeps the home's own edges out of the blur.
      vec2 near = 1.5 / vec2(textureSize(depthBuffer, 0));
      float amount = blurAt(vUv);
      for (int x = -1; x <= 1; x += 2) for (int y = -1; y <= 1; y += 2) amount = min(amount, blurAt(vUv + vec2(x, y) * near));
      gl_FragColor = vec4(amount);
    }`,
    { view: new THREE.Vector2(), range: new THREE.Vector2(), focus: new THREE.Vector3() },
  );

  constructor(
    private lens: THREE.PerspectiveCamera,
    private radius: number,
  ) {
    super(
      "HomeFocus",
      `uniform sampler2D amount;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 sum = inputColor.rgb;
        float blur = texture2D(amount, uv).r;
        if (blur > 0.0) {
          float total = 1.0;
          for (int i = 1; i <= 24; i++) {
            float turn = float(i) * 2.399963;
            vec2 at = uv + vec2(cos(turn), sin(turn) * aspect) * sqrt(float(i) / 24.0) * blur * 0.003;
            // Things in focus don't smear onto their surroundings.
            float share = texture2D(amount, at).r;
            sum += texture2D(inputBuffer, at).rgb * share;
            total += share;
          }
          sum /= total;
        }
        outputColor = vec4(sum, inputColor.a);
      }`,
      {
        attributes: EffectAttribute.DEPTH | EffectAttribute.CONVOLUTION,
        blendFunction: BlendFunction.SRC,
        uniforms: new Map([["amount", new THREE.Uniform(null)]]),
      },
    );
    (this.uniforms.get("amount") as THREE.Uniform).value = this.amount.texture;
  }

  override setDepthTexture(depth: THREE.Texture) {
    uniformsOf(this.measure).depthBuffer!.value = depth;
  }

  /** Follows the camera, so the whole home stays sharp at any zoom. */
  override update(renderer: THREE.WebGLRenderer, inputBuffer: THREE.WebGLRenderTarget) {
    const { lens, radius } = this;
    const { view, range, focus } = uniformsOf(this.measure);
    const tall = Math.tan((lens.fov * Math.PI) / 360);
    const away = lens.position.length();
    view!.value.set(tall * lens.aspect, tall);
    range!.value.set(lens.near, lens.far);
    focus!.value.set(away - radius, away + radius, radius * 3);
    this.measure.render(renderer, inputBuffer, this.amount);
  }

  override setSize(width: number, height: number) {
    this.amount.setSize(half(width), half(height));
  }
}

/** The last touch, after the film curve: a little contrast, faded blacks, warmer highlights and cooler shadows. */
export class FilmColor extends Effect {
  constructor() {
    super(
      "FilmColor",
      `void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        // Works on brightness as the eye sees it, not as light adds up.
        vec3 seen = pow(clamp(inputColor.rgb, 0.0, 1.0), vec3(1.0 / 2.2));
        seen = mix(seen, seen * seen * (3.0 - 2.0 * seen), 0.1);
        vec3 dark = (1.0 - seen) * (1.0 - seen);
        seen += 0.03 * dark * dark;
        float brightness = dot(seen, vec3(0.2126, 0.7152, 0.0722));
        seen = mix(vec3(brightness), seen, 1.03) + mix(vec3(-0.004, 0.0, 0.006), vec3(0.008, 0.003, -0.008), brightness);
        // Opacity only marked the glass until here. The page mustn't show through the picture.
        outputColor = vec4(pow(clamp(seen, 0.0, 1.0), vec3(2.2)), 1.0);
      }`,
      { blendFunction: BlendFunction.SRC },
    );
  }
}

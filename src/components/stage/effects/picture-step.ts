import { ShaderPass } from "postprocessing";
import { NoBlending, ShaderMaterial, Uniform } from "three";
import type { Texture } from "three";

type Uniforms = Record<string, Uniform>;
type PictureStep = { pass: ShaderPass; depth: Uniform<Texture | null> };

const VERTEX_SHADER = `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4( position.xy, 1.0, 1.0 );
}
`;

const FRAGMENT_INPUTS = `
uniform sampler2D inputBuffer;
uniform highp sampler2D depthBuffer;
varying vec2 vUv;
`;

export function createPictureStep(fragmentShader: string, uniforms: Uniforms = {}): PictureStep {
  const depth = new Uniform<Texture | null>(null);
  const material = new ShaderMaterial({
    uniforms: { inputBuffer: new Uniform(null), depthBuffer: depth, ...uniforms },
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_INPUTS + fragmentShader,
  });
  return { pass: new ShaderPass(material), depth };
}

export function halfSize(size: number): number {
  return Math.ceil(size / 2);
}

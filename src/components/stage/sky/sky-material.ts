import { AtmosphereMaterialBase } from "@takram/three-atmosphere";
import { Color, GLSL3, Uniform, Vector2, Vector3 } from "three";
import type { Camera, Scene, ShaderMaterialParameters, WebGLRenderer } from "three";

import { SKY_FRAGMENT, SKY_VERTEX } from "./sky-shaders.ts";

export type SkyUniforms = {
  eye: Uniform<Vector3>;
  exposure: Uniform<Vector3>;
  disc: Uniform<Color>;
  flatSky: Uniform<Color>;
  night: Uniform<number>;
  shown: Uniform<number>;
  fade: Uniform<Vector2>;
};

export class SkyMaterial extends AtmosphereMaterialBase {
  private readonly eye: Uniform<Vector3>;

  constructor(uniforms: SkyUniforms, { defines, ...looks }: ShaderMaterialParameters) {
    super({
      ...looks,
      uniforms,
      defines: { ...defines, SCATTERING_TEXTURE_R_SIZE: "1", TRANSMITTANCE_TEXTURE_HEIGHT: "1" },
      glslVersion: GLSL3,
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      depthTest: true,
      correctAltitude: false,
    });
    this.eye = uniforms.eye;
  }

  override onBeforeRender(_renderer: WebGLRenderer, _scene: Scene, camera: Camera): void {
    this.eye.value.setFromMatrixPosition(camera.matrixWorld);
    this.uniformsNeedUpdate = true;
  }
}

export function createSkyUniforms(): SkyUniforms {
  return {
    eye: new Uniform(new Vector3()),
    exposure: new Uniform(new Vector3()),
    disc: new Uniform(new Color(0, 0, 0)),
    flatSky: new Uniform(new Color(0, 0, 0)),
    night: new Uniform(0),
    shown: new Uniform(0),
    fade: new Uniform(new Vector2()),
  };
}

import {
  BoxGeometry,
  Data3DTexture,
  DataTexture,
  DoubleSide,
  HalfFloatType,
  LinearFilter,
  Mesh,
  PlaneGeometry,
} from "three";
import type { Color, Texture } from "three";

import { sunStrength } from "../../../lib/daylight.ts";
import { SKY_COLUMNS, SKY_ROWS } from "../../../lib/sky-data.ts";
import type { SkyData } from "../../../lib/sky-data.ts";
import { sunDirection } from "../../../lib/sun.ts";
import type { SunPosition } from "../../../lib/sun.ts";
import { skyFrame } from "./sky-frame.ts";
import { LOWEST_DRAWN, skyLight } from "./sky-light.ts";
import type { SkyLight } from "./sky-light.ts";
import { createSkyUniforms, SkyMaterial } from "./sky-material.ts";

export type Fade = [near: number, far: number];

const SUN_DISC = 24;
const FULL_DISC_ALTITUDE = 2;
const BETWEEN_LINES_AND_GLASS = -0.5;

export class Sky {
  readonly dome: Mesh<BoxGeometry, SkyMaterial>;
  readonly haze: Mesh<PlaneGeometry, SkyMaterial>;
  private readonly data: SkyData;
  private readonly uniforms = createSkyUniforms();
  private readonly textures: Texture[];

  constructor(data: SkyData) {
    this.data = data;
    const scattering = smoothly(new Data3DTexture(withViewsDown(data.scattering), SKY_COLUMNS, SKY_ROWS * 2, 1));
    const sunlight = smoothly(new DataTexture(data.sunlight, SKY_COLUMNS, 1));
    this.textures = [scattering, sunlight];

    const sky = new SkyMaterial(this.uniforms, { side: DoubleSide });
    sky.scatteringTexture = scattering;
    sky.transmittanceTexture = sunlight;
    const haze = new SkyMaterial(this.uniforms, {
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      defines: { HAZE: "1" },
    });
    haze.uniforms = sky.uniforms;

    this.dome = alwaysDrawn(new Mesh(new BoxGeometry(2, 2, 2), sky));
    this.haze = alwaysDrawn(new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), haze));
    this.haze.renderOrder = BETWEEN_LINES_AND_GLASS;
  }

  lightAt(altitude: number): SkyLight {
    return skyLight(this.data, altitude);
  }

  setSun({ altitude, azimuth }: SunPosition, facing: number, { light, exposure, night }: SkyLight): void {
    const { sunDirection: sun, worldToECEFMatrix: frame } = this.dome.material;
    frame.copy(skyFrame(facing));
    sun.set(...sunDirection({ altitude: Math.max(altitude, LOWEST_DRAWN), azimuth }, facing)).transformDirection(frame);
    this.uniforms.exposure.value.copy(exposure);
    this.uniforms.night.value = night;
    const strength = Math.min(1, sunStrength(altitude) / sunStrength(FULL_DISC_ALTITUDE));
    this.uniforms.disc.value.set(light.sun.color).multiplyScalar(SUN_DISC * strength);
  }

  setFlat(color: Color, fade: Fade): void {
    this.uniforms.flatSky.value.copy(color);
    this.uniforms.fade.value.set(...fade);
  }

  setShown(shown: number): void {
    this.uniforms.shown.value = shown;
  }

  dispose(): void {
    for (const texture of this.textures) {
      texture.dispose();
    }
    for (const mesh of [this.dome, this.haze]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}

function withViewsDown(viewsUp: Uint16Array): Uint16Array<ArrayBuffer> {
  const all = new Uint16Array(viewsUp.length * 2);
  all.set(viewsUp, viewsUp.length);
  return all;
}

function smoothly<Kind extends Texture>(texture: Kind): Kind {
  texture.type = HalfFloatType;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function alwaysDrawn<Kind extends Mesh>(mesh: Kind): Kind {
  mesh.frustumCulled = false;
  return mesh;
}

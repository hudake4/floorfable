import { Color, MathUtils, Vector3 } from "three";

import { daylight } from "../../../lib/daylight.ts";
import type { Daylight } from "../../../lib/daylight.ts";
import type { SkyData } from "../../../lib/sky-data.ts";
import { cosDegrees, sinDegrees } from "../../../lib/sun.ts";
import { beforeFilm } from "../effects/before-film.ts";
import { skyRadiance, sunRadiance } from "./air.ts";

export const BRIGHTEST_SKY = 1.6;
export const LOWEST_DRAWN = -4.5;

export type SkyLight = { light: Daylight; exposure: Vector3; night: number };

type Spot = { up: number; light: Vector3 };

const BRIGHTNESS = new Vector3(0.2126, 0.7152, 0.0722);
const DUSK_BALANCE = new Vector3(0.6, 1.4, 1.3);
const SKY_IN_BOUNCE = 0.3;
const FAINTEST = 1e-9;
const SPOTS = [4, 14, 30, 55].flatMap((up) => [22.5, 67.5, 112.5, 157.5].map((aside) => ({ up, aside })));

export function skyLight(data: SkyData, altitude: number): SkyLight {
  const plain = daylight(altitude);
  const night = 1 - MathUtils.smoothstep(altitude, -11, -3);
  const white = sunRadiance(data, 90);
  const balance = eyeBalance(altitude).divide(white);
  const spots = SPOTS.map(({ up, aside }) => ({
    up,
    light: skyRadiance(data, Math.max(altitude, LOWEST_DRAWN), up, aside).multiply(balance),
  }));

  const sun = sunRadiance(data, altitude).divide(white);
  const sky = lightFromSky(spots);
  const bounced = sky.clone().addScaledVector(sun, Math.max(0, sinDegrees(altitude)));
  const plainShare = 0.5 + night / 2;
  return {
    light: {
      sun: { color: toCss(atFullStrength(sun)), intensity: plain.sun.intensity },
      sky: {
        color: tint(sky.lerp(bounced, SKY_IN_BOUNCE), plain.sky.color, plainShare),
        bounce: tint(bounced, plain.sky.bounce, plainShare),
        intensity: plain.sky.intensity,
      },
      view: plain.view,
    },
    exposure: balance.clone().multiplyScalar(exposureFor(spots, plain.view)),
    night,
  };
}

function eyeBalance(altitude: number): Vector3 {
  return new Vector3(1, 1, 1).lerp(DUSK_BALANCE, 1 - MathUtils.smoothstep(altitude, -4, 6));
}

function exposureFor(spots: Spot[], view: string): number {
  const logs = spots.map(({ light }) => Math.log(Math.max(brightnessOf(light), FAINTEST)));
  const middle = Math.exp(logs.reduce((sum, log) => sum + log, 0) / logs.length);
  const goal = brightnessOf(toLight(beforeFilm(view)));
  const beforeLevellingOff = goal / (1 - goal / BRIGHTEST_SKY);
  return beforeLevellingOff / middle;
}

function lightFromSky(spots: Spot[]): Vector3 {
  const sky = new Vector3();
  let total = 0;
  for (const { up, light } of spots) {
    const share = sinDegrees(up) * cosDegrees(up);
    sky.addScaledVector(light, share * Math.PI);
    total += share;
  }
  return sky.divideScalar(total);
}

function tint(light: Vector3, plain: string, plainShare: number): string {
  const plainLight = toLight(new Color(plain));
  return toCss(asBrightAs(light, brightnessOf(plainLight)).lerp(plainLight, plainShare));
}

function asBrightAs(light: Vector3, goal: number): Vector3 {
  const scaled = light.clone().multiplyScalar(goal / brightnessOf(light));
  const most = Math.max(...scaled.toArray());
  return most > 1 ? scaled.lerp(new Vector3(goal, goal, goal), (most - 1) / (most - goal)) : scaled;
}

function atFullStrength(light: Vector3): Vector3 {
  return light.clone().divideScalar(Math.max(...light.toArray(), FAINTEST));
}

function brightnessOf(light: Vector3): number {
  return light.dot(BRIGHTNESS);
}

function toLight(color: Color): Vector3 {
  return new Vector3(color.r, color.g, color.b);
}

function toCss({ x: red, y: green, z: blue }: Vector3): string {
  return `#${new Color(red, green, blue).getHexString()}`;
}

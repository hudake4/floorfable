import { itemAt } from "./item-at.ts";
import { clamp } from "./plan/geometry.ts";
import { HORIZON, sinDegrees } from "./sun.ts";

type Rgb = [red: number, green: number, blue: number];
type Stage = { altitude: number; sun: Rgb; sky: Rgb; bounce: Rgb; view: Rgb; brightness: number };

export type Daylight = {
  sun: { color: string; intensity: number };
  sky: { color: string; bounce: string; intensity: number };
  view: string;
};

const FULL_SUN = 7.5;

const STAGES: Stage[] = [
  {
    altitude: -12,
    sun: [255, 110, 50],
    sky: [138, 158, 212],
    bounce: [112, 120, 160],
    view: [14, 22, 44],
    brightness: 0.95,
  },
  {
    altitude: -6,
    sun: [255, 110, 50],
    sky: [158, 172, 216],
    bounce: [134, 136, 164],
    view: [52, 68, 112],
    brightness: 1.05,
  },
  {
    altitude: 0,
    sun: [255, 120, 58],
    sky: [218, 204, 210],
    bounce: [186, 168, 160],
    view: [232, 170, 140],
    brightness: 1.3,
  },
  {
    altitude: 6,
    sun: [255, 172, 104],
    sky: [228, 228, 234],
    bounce: [208, 196, 182],
    view: [218, 212, 206],
    brightness: 1.5,
  },
  {
    altitude: 20,
    sun: [255, 224, 184],
    sky: [232, 240, 248],
    bounce: [220, 214, 202],
    view: [176, 208, 228],
    brightness: 1.7,
  },
  {
    altitude: 50,
    sun: [255, 244, 228],
    sky: [234, 242, 251],
    bounce: [226, 221, 210],
    view: [156, 200, 230],
    brightness: 1.8,
  },
];

export function daylight(altitude: number): Daylight {
  const above = STAGES.findIndex((stage) => stage.altitude >= altitude);
  const upperIndex = above === -1 ? STAGES.length - 1 : Math.max(1, above);
  const lower = itemAt(STAGES, upperIndex - 1);
  const upper = itemAt(STAGES, upperIndex);
  const share = clamp((altitude - lower.altitude) / (upper.altitude - lower.altitude), 0, 1);
  return {
    sun: { color: mix(lower.sun, upper.sun, share), intensity: FULL_SUN * sunStrength(altitude) },
    sky: {
      color: mix(lower.sky, upper.sky, share),
      bounce: mix(lower.bounce, upper.bounce, share),
      intensity: blend(lower.brightness, upper.brightness, share),
    },
    view: mix(lower.view, upper.view, share),
  };
}

export function sunStrength(altitude: number): number {
  if (altitude <= HORIZON) {
    return 0;
  }
  const height = Math.max(0, altitude);
  const airMass = 1 / (sinDegrees(height) + 0.50572 * (height + 6.07995) ** -1.6364);
  const visibleDisc = Math.min(1, (altitude - HORIZON) / (2 * -HORIZON));
  return 0.7 ** (airMass ** 0.678) * visibleDisc;
}

function mix(from: Rgb, to: Rgb, share: number): string {
  const [red, green, blue] = [blend(from[0], to[0], share), blend(from[1], to[1], share), blend(from[2], to[2], share)];
  return `rgb(${Math.round(red)}, ${Math.round(green)}, ${Math.round(blue)})`;
}

function blend(from: number, to: number, share: number): number {
  return from + (to - from) * share;
}

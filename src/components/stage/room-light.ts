import { Color } from "three";

import { daylight } from "../../lib/daylight.ts";
import type { Daylight } from "../../lib/daylight.ts";
import { clamp } from "../../lib/plan/geometry.ts";

type AmbientSplit = { room: number; sky: number };

const NIGHT = daylight(-90).sky.intensity;
const DAY = daylight(90).sky.intensity;
const DAY_SHARE = 0.3;
const NIGHT_SHARE = 0.06;

export function splitAmbient(sky: Daylight["sky"], hasPicture: boolean): AmbientSplit {
  if (!hasPicture) {
    return { room: 0, sky: sky.intensity };
  }
  const day = clamp((sky.intensity - NIGHT) / (DAY - NIGHT), 0, 1);
  const share = NIGHT_SHARE + (DAY_SHARE - NIGHT_SHARE) * day;
  const tone = (brightnessOf(sky.color) + brightnessOf(sky.bounce)) / 2;
  return { room: (sky.intensity * tone * share) / Math.PI, sky: sky.intensity * (1 - share) };
}

function brightnessOf(color: string): number {
  const { r: red, g: green, b: blue } = new Color(color);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

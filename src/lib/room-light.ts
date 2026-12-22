import * as THREE from "three";
import { daylight, type Daylight } from "./sun.ts";

const NIGHT = daylight(-90).sky.intensity;
const DAY = daylight(90).sky.intensity;
/** The most of the light all around that comes from the picture of a room. The rest is even and has the sky's colour. */
const DAY_SHARE = 0.3;
const NIGHT_SHARE = 0.06;

/**
 * Splits the light all around between the picture of a room, which brings out texture, and even
 * light from the sky. Together they're as bright as the sky alone would be, so the picture never
 * lights up a night or washes out the sun. It's white, so it also gives way to the blue of a dark sky.
 */
export function splitAmbient(sky: Daylight["sky"], picture: boolean): { room: number; sky: number } {
  if (!picture) return { room: 0, sky: sky.intensity };
  const day = Math.min(1, Math.max(0, (sky.intensity - NIGHT) / (DAY - NIGHT)));
  const share = NIGHT_SHARE + (DAY_SHARE - NIGHT_SHARE) * day;
  // A dark blue sky gives less light than a white one of the same strength.
  const tone = (brightnessOf(sky.color) + brightnessOf(sky.bounce)) / 2;
  // The picture's light averages 1 from every direction, and a surface gathers pi times that.
  return { room: (sky.intensity * tone * share) / Math.PI, sky: sky.intensity * (1 - share) };
}

function brightnessOf(color: string): number {
  const { r, g, b } = new THREE.Color(color);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

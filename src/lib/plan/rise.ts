import { clamp, middleOf } from "./geometry.ts";
import type { Wall } from "./model.ts";

export const RISE_SECONDS = 2;
const FLAT_SECONDS = 0.2;
const SECONDS_PER_WALL = 1;
const WAVE = { x: 1, z: 0.6 };
const FLAT_HEIGHT_SHARE = 0.01;
const LONGEST_STEP = 0.1;

export function placesInWave(walls: Wall[]): number[] {
  const along = walls.map((wall) => {
    const { x, z } = middleOf(wall);
    return x * WAVE.x + z * WAVE.z;
  });
  const first = Math.min(...along);
  const span = Math.max(...along) - first;
  return along.map((at) => (span > 0 ? (at - first) / span : 0));
}

export function riseAt(place: number, seconds: number): number {
  if (seconds >= RISE_SECONDS) {
    return 1;
  }
  const start = FLAT_SECONDS + place * (RISE_SECONDS - FLAT_SECONDS - SECONDS_PER_WALL);
  const left = 1 - clamp((seconds - start) / SECONDS_PER_WALL, 0, 1);
  return 1 - left ** 3;
}

export function lowestRise(seconds: number): number {
  return riseAt(1, seconds);
}

export function drawnHeight(rise: number): number {
  return 1 - (1 - FLAT_HEIGHT_SHARE) * (1 - rise);
}

export function nextRise(seconds: number, delta: number): number {
  return Math.min(seconds + Math.min(delta, LONGEST_STEP), RISE_SECONDS);
}

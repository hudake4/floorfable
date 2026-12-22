import type { Wall } from "./build.ts";

/** From the flat plan to the finished home. */
export const RISE_SECONDS = 2;
/** The plan lies flat for a moment, so it can be recognised. */
const FLAT_SECONDS = 0.2;
const SECONDS_PER_WALL = 1;
/** The wave crosses the plan from left to right, and a little from back to front. */
const WAVE = { x: 1, z: 0.6 };
/** Flat walls are drawn this share of full height, 2.5 cm, so they lie on the floor like the lines of a drawing. */
const FLAT = 0.01;
/** A stall, such as the first frame's, counts for no more than this, so it can't use up the animation. */
const LONGEST_STEP = 0.1;

/**
 * Where the wave reaches each wall: 0 is the first to rise and 1 is the last. A wall has one place,
 * taken from its middle, so all of it rises together and its doors and windows keep their proportions.
 */
export function placesInWave(walls: Wall[]): number[] {
  const along = walls.map(({ start, end }) => ((start.x + end.x) * WAVE.x + (start.z + end.z) * WAVE.z) / 2);
  const first = Math.min(...along);
  const span = Math.max(...along) - first;
  return along.map((at) => (span > 0 ? (at - first) / span : 0));
}

/** How far a wall has risen, from 0, flat, to 1, full height. */
export function riseAt(place: number, seconds: number): number {
  if (seconds >= RISE_SECONDS) return 1;
  const start = FLAT_SECONDS + place * (RISE_SECONDS - FLAT_SECONDS - SECONDS_PER_WALL);
  const left = 1 - Math.min(Math.max((seconds - start) / SECONDS_PER_WALL, 0), 1);
  return 1 - left ** 3;
}

/** How far every wall has risen at least. Anything that stands or lies on the walls can follow this. */
export const lowestRise = (seconds: number) => riseAt(1, seconds);

/** What to multiply heights by when drawing something that has risen this far. Exactly 1 once it's up. */
export const drawnHeight = (rise: number) => 1 - (1 - FLAT) * (1 - rise);

export const nextRise = (seconds: number, delta: number) => Math.min(seconds + Math.min(delta, LONGEST_STEP), RISE_SECONDS);

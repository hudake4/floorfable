// How much the 3D view may spend on effects, and how that's decided.

/** High has every effect. Low keeps soft corner shadows and colour, which even phones can draw smoothly. */
export type Quality = "high" | "low";

export type Device = {
  /** Used mainly by touch, like a phone or tablet. */
  touch: boolean;
  /** Processor cores and gigabytes of memory, where the browser says. */
  cores?: number;
  memory?: number;
};

type Clues = {
  /** What someone picked by hand, now or on an earlier visit. */
  chosen: Quality | null;
  device: Device;
  /** Whether High has already proved too slow on this visit. */
  tooSlow: boolean;
};

/** A choice made by hand always wins. Otherwise start at High unless the device looks weak or has fallen behind. */
export function pickQuality({ chosen, device, tooSlow }: Clues): Quality {
  if (chosen) return chosen;
  const weak = device.touch || (device.cores ?? 8) <= 2 || (device.memory ?? 8) <= 2;
  return weak || tooSlow ? "low" : "high";
}

/** Reads a remembered choice. Browser storage can hold anything, so whatever isn't a quality counts as no choice. */
export const readChoice = (stored: string | null): Quality | null => (stored === "high" || stored === "low" ? stored : null);

/** Enough frames that a few hiccups, such as the first ones after loading, can't tip the balance. */
export const FRAMES_TO_JUDGE = 40;
/** Milliseconds. Below 40 frames a second, turning and walking start to look jerky. */
const SLOW_FRAME = 25;

/** Whether the latest frames were mostly slow. `times` holds the milliseconds each took, oldest first. */
export function isTooSlow(times: number[]): boolean {
  const latest = times.slice(-FRAMES_TO_JUDGE);
  return latest.length === FRAMES_TO_JUDGE && latest.filter((time) => time > SLOW_FRAME).length > FRAMES_TO_JUDGE / 2;
}

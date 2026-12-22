import { useSyncExternalStore } from "react";
import { pickQuality, readChoice, type Quality } from "./quality.ts";

// The one place that holds the quality in use. It lives outside React, so the page and the 3D view,
// which React draws separately, always agree.

const KEY = "floorfable.quality";
const listeners = new Set<() => void>();
let chosen: Quality | null | undefined;
let tooSlow = false;

/** Storage can be blocked or full. The choice then lasts until the page is closed. */
function currentChoice(): Quality | null {
  if (chosen === undefined) {
    try {
      chosen = readChoice(localStorage.getItem(KEY));
    } catch {
      chosen = null;
    }
  }
  return chosen;
}

function read(): Quality {
  const { hardwareConcurrency: cores, deviceMemory: memory } = navigator as Navigator & { deviceMemory?: number };
  return pickQuality({ chosen: currentChoice(), device: { touch: matchMedia("(pointer: coarse)").matches, cores, memory }, tooSlow });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The quality in use. Works on the page and inside the 3D view. The server can't know the device, so it answers High. */
export const useQuality = (): Quality => useSyncExternalStore(subscribe, read, () => "high");

/** Sets the quality by hand and remembers it. Nothing overrules it after this. */
export function chooseQuality(quality: Quality) {
  chosen = quality;
  try {
    localStorage.setItem(KEY, quality);
  } catch {
    // See currentChoice.
  }
  listeners.forEach((listener) => listener());
}

/** Whether slow frames would still change anything. */
export const mayLowerQuality = () => read() === "high" && currentChoice() === null;

/** Drops to Low for the rest of this visit, unless someone chose the quality by hand. */
export function lowerQuality() {
  tooSlow = true;
  listeners.forEach((listener) => listener());
}

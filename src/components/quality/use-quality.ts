import { useSyncExternalStore } from "react";

import { pickQuality, readChoice } from "../../lib/quality.ts";
import type { Device, Quality } from "../../lib/quality.ts";

const STORAGE_KEY = "floorfable.quality";
const listeners = new Set<() => void>();
let choice: Quality | null | undefined;
let isTooSlow = false;

export function useQuality(): Quality {
  return useSyncExternalStore(subscribe, currentQuality, () => "high");
}

export function chooseQuality(quality: Quality): void {
  choice = quality;
  saveChoice(quality);
  announce();
}

export function mayLowerQuality(): boolean {
  return currentQuality() === "high" && currentChoice() === null;
}

export function lowerQuality(): void {
  isTooSlow = true;
  announce();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function announce(): void {
  for (const listener of listeners) {
    listener();
  }
}

function currentQuality(): Quality {
  return pickQuality({ chosen: currentChoice(), device: describeDevice(), tooSlow: isTooSlow });
}

function currentChoice(): Quality | null {
  if (choice === undefined) {
    choice = loadChoice();
  }
  return choice;
}

function loadChoice(): Quality | null {
  try {
    return readChoice(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

function saveChoice(quality: Quality): void {
  try {
    localStorage.setItem(STORAGE_KEY, quality);
  } catch (error) {
    console.warn("The quality can't be saved, so it lasts until the page is closed.", error);
  }
}

function describeDevice(): Device {
  return {
    touch: globalThis.matchMedia("(pointer: coarse)").matches,
    cores: navigator.hardwareConcurrency,
    memory: findMemory(),
  };
}

function findMemory(): number | undefined {
  if ("deviceMemory" in navigator && typeof navigator.deviceMemory === "number") {
    return navigator.deviceMemory;
  }
  return undefined;
}

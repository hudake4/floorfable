import type { RefObject } from "react";

export type Entry = { progress: number; climbing: boolean; skip: boolean };
export type EntryRef = RefObject<Entry>;

export function onTheGround(): Entry {
  return { progress: 1, climbing: false, skip: true };
}

import { itemAt } from "../item-at.ts";
import { distance } from "./geometry.ts";
import type { Spot } from "./geometry.ts";

export type Point = { x: number; y: number; z: number };

const FEWEST_STEPS = 8;
const MOST_STEPS = 400;
const STEP_LENGTH = 0.05;

export function away(from: Spot, way: Spot, reach: number): Spot {
  return { x: from.x + way.x * reach, z: from.z + way.z * reach };
}

export function headingOf(way: Spot): number {
  return Math.atan2(-way.x, -way.z);
}

export function between(from: Point, to: Point, share: number): Point {
  return {
    x: from.x + (to.x - from.x) * share,
    y: from.y + (to.y - from.y) * share,
    z: from.z + (to.z - from.z) * share,
  };
}

export function spanOf(from: Point, to: Point): number {
  return Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
}

export function line(from: Point, to: Point): Point[] {
  return curve([from, to]);
}

export function curve(handles: Point[]): Point[] {
  let length = 0;
  for (const [index, handle] of handles.slice(1).entries()) {
    const previous = itemAt(handles, index);
    length += Math.hypot(distance(handle, previous), handle.y - previous.y);
  }
  const steps = Math.min(MOST_STEPS, Math.max(FEWEST_STEPS, Math.ceil(length / STEP_LENGTH)));
  return Array.from({ length: steps + 1 }, (_, step) => pointOnCurve(handles, step / steps));
}

function pointOnCurve(handles: Point[], share: number): Point {
  let points = handles;
  while (points.length > 1) {
    const current = points;
    points = current.slice(1).map((point, index) => between(itemAt(current, index), point, share));
  }
  return itemAt(points, 0);
}

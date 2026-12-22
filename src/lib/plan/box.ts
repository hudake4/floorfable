import { distance, isInside, middleOf } from "./geometry.ts";
import type { Spot } from "./geometry.ts";
import type { Wall } from "./model.ts";
import { pointOnWall } from "./walls.ts";

export type Box = { at: Spot; along: Spot; width: number; depth: number };
type Turn = { cos: number; sin: number };

const TOUCHING = 1e-6;

export function facing(angle: number): Spot {
  return { x: Math.sin(angle), z: Math.cos(angle) };
}

export function footprint({ at, angle, width, depth }: Omit<Box, "along"> & { angle: number }): Box {
  return { at, along: { x: Math.cos(angle), z: -Math.sin(angle) }, width, depth };
}

export function wallBox(wall: Wall, stretch: { from: number; to: number } = wholeOf(wall), reach = 0): Box {
  const { from, to } = stretch;
  const along = {
    x: (wall.end.x - wall.start.x) / wall.length,
    z: (wall.end.z - wall.start.z) / wall.length,
  };
  return { at: pointOnWall(wall, (from + to) / 2), along, width: to - from, depth: wall.thickness + reach * 2 };
}

function wholeOf({ length, extendStart, extendEnd }: Wall): { from: number; to: number } {
  return { from: -extendStart, to: length + extendEnd };
}

export function cornersOf({ at, along, width, depth }: Box): Spot[] {
  const across = { x: (along.x * width) / 2, z: (along.z * width) / 2 };
  const down = { x: (-along.z * depth) / 2, z: (along.x * depth) / 2 };
  return [
    { x: at.x - across.x - down.x, z: at.z - across.z - down.z },
    { x: at.x + across.x - down.x, z: at.z + across.z - down.z },
    { x: at.x + across.x + down.x, z: at.z + across.z + down.z },
    { x: at.x - across.x + down.x, z: at.z - across.z + down.z },
  ];
}

export function overlaps(first: Box, second: Box): boolean {
  if (isFarApart(first, second, 0)) {
    return false;
  }
  const turn = {
    cos: Math.abs(first.along.x * second.along.x + first.along.z * second.along.z),
    sin: Math.abs(first.along.x * second.along.z - first.along.z * second.along.x),
  };
  return !hasGapBeside(first, second, turn) && !hasGapBeside(second, first, turn);
}

export function isNear(first: Box, second: Box, gap: number): boolean {
  if (isFarApart(first, second, gap)) {
    return false;
  }
  return (
    overlaps(first, second) ||
    cornersOf(first).some((corner) => distanceToBox(corner, second) < gap) ||
    cornersOf(second).some((corner) => distanceToBox(corner, first) < gap)
  );
}

export function isBoxInside(box: Box, outline: Spot[]): boolean {
  if (!cornersOf(box).every((corner) => isInside(corner, outline))) {
    return false;
  }
  return !outline.some((start, index) => overlapsEdge(box, start, outline[(index + 1) % outline.length] ?? start));
}

export function distanceToBox(spot: Spot, { at, along, width, depth }: Box): number {
  const x = spot.x - at.x;
  const z = spot.z - at.z;
  const beyondSide = Math.abs(x * along.x + z * along.z) - width / 2;
  const beyondFront = Math.abs(z * along.x - x * along.z) - depth / 2;
  return Math.hypot(Math.max(beyondSide, 0), Math.max(beyondFront, 0));
}

function isFarApart(first: Box, second: Box, gap: number): boolean {
  const reach = (first.width + first.depth + second.width + second.depth) / 2 + gap;
  return Math.abs(second.at.x - first.at.x) > reach || Math.abs(second.at.z - first.at.z) > reach;
}

function hasGapBeside(box: Box, other: Box, { cos, sin }: Turn): boolean {
  const x = other.at.x - box.at.x;
  const z = other.at.z - box.at.z;
  const sideways = Math.abs(x * box.along.x + z * box.along.z);
  const ahead = Math.abs(z * box.along.x - x * box.along.z);
  return (
    sideways > (box.width + other.width * cos + other.depth * sin) / 2 - TOUCHING ||
    ahead > (box.depth + other.width * sin + other.depth * cos) / 2 - TOUCHING
  );
}

function overlapsEdge(box: Box, start: Spot, end: Spot): boolean {
  const length = distance(start, end);
  if (length < TOUCHING) {
    return false;
  }
  const along = { x: (end.x - start.x) / length, z: (end.z - start.z) / length };
  return overlaps(box, { at: middleOf({ start, end }), along, width: length, depth: 0 });
}

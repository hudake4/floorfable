import { clamp, distance, middleOf } from "./geometry.ts";
import type { Segment } from "./geometry.ts";
import { MIN_OPENING } from "./joins.ts";
import type { Wall } from "./model.ts";
import type { OpeningKind } from "./schema.ts";
import { distanceAlongWall, distanceToWall } from "./walls.ts";

export type PlacedOpening = Segment & { kind: OpeningKind };

const OPENING_REACH = 0.5;
const PARALLEL_ENOUGH = 0.8;

export function placeOpening(walls: Wall[], opening: PlacedOpening): boolean {
  const wall = distance(opening.start, opening.end) < MIN_OPENING ? null : findNearestWall(walls, opening);
  if (!wall) {
    return false;
  }
  const ends = [distanceAlongWall(opening.start, wall), distanceAlongWall(opening.end, wall)];
  const from = clamp(Math.min(...ends), 0, wall.length);
  const to = clamp(Math.max(...ends), 0, wall.length);
  const overlaps = wall.openings.some((other) => from < other.to && to > other.from);
  if (to - from < MIN_OPENING || overlaps) {
    return false;
  }
  wall.openings = [...wall.openings, { kind: opening.kind, from, to }].toSorted(
    (first, second) => first.from - second.from,
  );
  return true;
}

function findNearestWall(walls: Wall[], opening: Segment): Wall | null {
  const middle = middleOf(opening);
  let nearest: Wall | null = null;
  let nearestGap = OPENING_REACH;
  for (const wall of walls) {
    const gap = distanceToWall(middle, wall);
    if (alignment(wall, opening) < PARALLEL_ENOUGH || gap > nearestGap) {
      continue;
    }
    nearest = wall;
    nearestGap = gap;
  }
  return nearest;
}

function alignment(wall: Wall, { start, end }: Segment): number {
  const dot = (wall.end.x - wall.start.x) * (end.x - start.x) + (wall.end.z - wall.start.z) * (end.z - start.z);
  return Math.abs(dot) / (wall.length * distance(start, end));
}

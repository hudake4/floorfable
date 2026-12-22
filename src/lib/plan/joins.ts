import { distance, middleOf } from "./geometry.ts";
import type { Segment, Spot } from "./geometry.ts";
import type { Wall } from "./model.ts";
import { distanceAlongWall, distanceToWall, pointOnWall } from "./walls.ts";

type Join = { at: Spot; extend: number };

export const MIN_OPENING = 0.3;
const AXIS_SNAP = Math.sin((3 * Math.PI) / 180);
const JOIN_DISTANCE = 0.35;
const BRIDGE_DISTANCE = 0.3;
const SHORTEST_WALL = 0.1;
const NEARLY_PARALLEL = 0.2;

export function straighten({ start, end }: Segment): Segment {
  const length = distance(start, end);
  if (Math.abs(end.x - start.x) / length < AXIS_SNAP) {
    const x = (start.x + end.x) / 2;
    return { start: { x, z: start.z }, end: { x, z: end.z } };
  }
  if (Math.abs(end.z - start.z) / length < AXIS_SNAP) {
    const z = (start.z + end.z) / 2;
    return { start: { x: start.x, z }, end: { x: end.x, z } };
  }
  return { start, end };
}

export function bridgeGaps(walls: Wall[], openings: Segment[]): Wall[] {
  let bridged = walls;
  for (const opening of openings) {
    bridged = bridgeGap(bridged, opening);
  }
  return bridged;
}

function bridgeGap(walls: Wall[], opening: Segment): Wall[] {
  const middle = middleOf(opening);
  const inLine = walls.filter((wall) => runsAlong(wall, opening));
  const alreadySitsInWall = inLine.some((wall) => distanceToWall(middle, wall) < BRIDGE_DISTANCE);
  if (distance(opening.start, opening.end) < MIN_OPENING || alreadySitsInWall) {
    return walls;
  }

  const pieces = inLine.filter((wall) => endsBeside(wall, opening));
  const [longest, ...others] = pieces.toSorted((first, second) => second.length - first.length);
  if (!longest) {
    return walls;
  }

  const reach = [longest, ...others, opening].flatMap(({ start, end }) => [
    distanceAlongWall(start, longest),
    distanceAlongWall(end, longest),
  ]);
  const from = Math.min(...reach);
  const to = Math.max(...reach);
  const whole = { ...longest, start: pointOnWall(longest, from), end: pointOnWall(longest, to), length: to - from };
  return [...walls.filter((wall) => !pieces.includes(wall)), whole];
}

function endsBeside(wall: Wall, opening: Segment): boolean {
  return [wall.start, wall.end].some(
    (tip) => Math.min(distance(tip, opening.start), distance(tip, opening.end)) < BRIDGE_DISTANCE,
  );
}

function runsAlong(wall: Wall, { start, end }: Segment): boolean {
  return [start, end].every((spot) => {
    const nearest = pointOnWall(wall, distanceAlongWall(spot, wall));
    return distance(spot, nearest) < BRIDGE_DISTANCE;
  });
}

export function joinWalls(walls: Wall[]): Wall[] {
  return walls.map((wall) => joinToNeighbours(wall, walls));
}

function joinToNeighbours(wall: Wall, walls: Wall[]): Wall {
  const startJoin = findJoin(wall, wall.start, walls);
  const endJoin = findJoin(wall, wall.end, walls);
  const start = startJoin?.at ?? wall.start;
  const end = endJoin?.at ?? wall.end;
  const length = distance(start, end);
  if (length < SHORTEST_WALL) {
    return wall;
  }
  return { ...wall, start, end, length, extendStart: startJoin?.extend ?? 0, extendEnd: endJoin?.extend ?? 0 };
}

function findJoin(wall: Wall, tip: Spot, walls: Wall[]): Join | null {
  let best: Join | null = null;
  let bestMove = JOIN_DISTANCE;
  for (const other of walls) {
    const at = other === wall ? null : crossingOf(wall, other);
    if (!at) {
      continue;
    }
    const move = distance(at, tip);
    if (move > bestMove || distanceToWall(at, other) > JOIN_DISTANCE) {
      continue;
    }
    const isCorner = Math.min(distance(at, other.start), distance(at, other.end)) <= JOIN_DISTANCE;
    best = { at, extend: isCorner ? other.thickness / 2 : 0 };
    bestMove = move;
  }
  return best;
}

function crossingOf(wall: Wall, other: Wall): Spot | null {
  const direction = directionOf(wall);
  const otherDirection = directionOf(other);
  const cross = direction.x * otherDirection.z - direction.z * otherDirection.x;
  if (Math.abs(cross) < NEARLY_PARALLEL) {
    return null;
  }
  const along =
    ((other.start.x - wall.start.x) * otherDirection.z - (other.start.z - wall.start.z) * otherDirection.x) / cross;
  return { x: wall.start.x + direction.x * along, z: wall.start.z + direction.z * along };
}

function directionOf({ start, end, length }: Wall): Spot {
  return { x: (end.x - start.x) / length, z: (end.z - start.z) / length };
}

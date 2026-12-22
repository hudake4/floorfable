import { hasText } from "../has-text.ts";
import { clamp, distance, polygonArea } from "./geometry.ts";
import type { Spot } from "./geometry.ts";
import { bridgeGaps, joinWalls, straighten } from "./joins.ts";
import type { Plan, Room, Wall } from "./model.ts";
import { placeOpening } from "./openings.ts";
import { hasFiniteEnds, isFinitePixel, pixelLength } from "./pixels.ts";
import { findScale } from "./scale.ts";
import type { Pixel, RawPlan } from "./schema.ts";

type RawWall = RawPlan["walls"][number];
type ToSpot = (pixel: Pixel) => Spot;
type PixelBounds = { left: number; right: number; top: number; bottom: number };

const FEWEST_WALLS = 3;
const SHORTEST_WALL_PIXELS = 2;
const SMALLEST_ROOM = 0.3;
const MISPLACED_SHARE = 0.1;

export class UnusablePlanError extends Error {
  override name = "UnusablePlanError";
}

export function buildPlan(raw: RawPlan): Plan {
  const drawn = findUsableWalls(raw);
  const bounds = findBounds(drawn);
  const { scale, warnings } = findScale(raw, bounds.right - bounds.left);
  const { metersPerPixel } = scale;
  const toSpot = makeToSpot(bounds, metersPerPixel);

  const openings = raw.openings
    .filter((opening) => hasFiniteEnds(opening))
    .map(({ kind, start, end }) => ({ kind, start: toSpot(start), end: toSpot(end) }));
  const traced = drawn.map((wall) => traceWall(wall, metersPerPixel, toSpot));
  const walls = joinWalls(bridgeGaps(traced, openings));
  const unplaced = raw.openings.length - openings.filter((opening) => placeOpening(walls, opening)).length;

  return {
    walls,
    rooms: traceRooms(raw, toSpot),
    width: (bounds.right - bounds.left) * metersPerPixel,
    depth: (bounds.bottom - bounds.top) * metersPerPixel,
    scale,
    warnings: [...raw.notes, ...warnings, ...describeUnplaced(unplaced)],
    unplaced,
  };
}

export function looksWrong(raw: RawPlan): boolean {
  if (hasText(raw.problem)) {
    return false;
  }
  try {
    return buildPlan(raw).unplaced > raw.openings.length * MISPLACED_SHARE;
  } catch {
    return true;
  }
}

function findUsableWalls(raw: RawPlan): RawWall[] {
  if (hasText(raw.problem)) {
    throw new UnusablePlanError(raw.problem);
  }
  const drawn = raw.walls.filter((wall) => hasFiniteEnds(wall) && pixelLength(wall) > SHORTEST_WALL_PIXELS);
  if (drawn.length < FEWEST_WALLS) {
    throw new UnusablePlanError("Too few walls could be made out. Try a sharper or more tightly cropped picture.");
  }
  return drawn;
}

function findBounds(walls: RawWall[]): PixelBounds {
  const across = walls.flatMap(({ start, end }) => [start.x, end.x]);
  const down = walls.flatMap(({ start, end }) => [start.y, end.y]);
  return { left: Math.min(...across), right: Math.max(...across), top: Math.min(...down), bottom: Math.max(...down) };
}

function makeToSpot({ left, right, top, bottom }: PixelBounds, metersPerPixel: number): ToSpot {
  const centerX = (left + right) / 2;
  const centerY = (top + bottom) / 2;
  return ({ x, y }) => ({ x: (x - centerX) * metersPerPixel, z: (y - centerY) * metersPerPixel });
}

function traceWall(wall: RawWall, metersPerPixel: number, toSpot: ToSpot): Wall {
  const { start, end } = straighten({ start: toSpot(wall.start), end: toSpot(wall.end) });
  const usualThickness = wall.exterior ? 0.2 : 0.12;
  const thickness = wall.thickness > 0 ? wall.thickness * metersPerPixel : usualThickness;
  return {
    start,
    end,
    length: distance(start, end),
    thickness: clamp(thickness, 0.08, 0.5),
    exterior: wall.exterior,
    extendStart: 0,
    extendEnd: 0,
    openings: [],
  };
}

function traceRooms(raw: RawPlan, toSpot: ToSpot): Room[] {
  return raw.rooms
    .map(({ name, kind, corners: pixels }) => {
      const corners = pixels.filter((pixel) => isFinitePixel(pixel)).map((pixel) => toSpot(pixel));
      return { name, kind, corners, area: polygonArea(corners) };
    })
    .filter(({ corners, area }) => corners.length >= 3 && area > SMALLEST_ROOM);
}

function describeUnplaced(count: number): string[] {
  if (count === 0) {
    return [];
  }
  const subject = count === 1 ? "door or window" : "doors or windows";
  const verb = count === 1 ? "was" : "were";
  return [`${count} ${subject} couldn't be matched to a wall and ${verb} left out.`];
}

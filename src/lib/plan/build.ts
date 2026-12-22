import type { Pixel, RawPlan, RoomKind } from "./schema.ts";

/** A position on the floor in metres. x runs right and z runs down the page. */
export type Spot = { x: number; z: number };

export type Opening = {
  kind: "door" | "window" | "passage";
  /** Distances in metres along the wall, measured from its start. */
  from: number;
  to: number;
};

export type Wall = {
  start: Spot;
  end: Spot;
  length: number;
  thickness: number;
  exterior: boolean;
  /** Extra length past each end, so two walls meeting at a corner leave no notch. */
  extendStart: number;
  extendEnd: number;
  openings: Opening[];
};

export type Room = { name: string; kind: RoomKind; corners: Spot[]; area: number };

export type Plan = {
  walls: Wall[];
  rooms: Room[];
  width: number;
  depth: number;
  /** "measured" when printed dimensions set the scale, "estimated" when Claude guessed it. */
  scale: { metersPerPixel: number; source: "measured" | "estimated" };
  warnings: string[];
  /** Doors and windows that matched no wall, a sign the reading went wrong. */
  unplaced: number;
};

export const WALL_HEIGHT = 2.5;
const DOOR_TOP = 2.05;
const WINDOW_SILL = 0.9;
export const GLASS_THICKNESS = 0.02;

const AXIS_SNAP = Math.sin((3 * Math.PI) / 180);
const JOIN_DISTANCE = 0.35;
const BRIDGE_DISTANCE = 0.3;
const OPENING_REACH = 0.5;
const MIN_OPENING = 0.3;

export class UnusablePlanError extends Error {}

export function buildPlan(raw: RawPlan): Plan {
  if (raw.problem) throw new UnusablePlanError(raw.problem);
  const drawn = raw.walls.filter((w) => isFinitePoint(w.start) && isFinitePoint(w.end) && pixelDistance(w.start, w.end) > 2);
  if (drawn.length < 3) {
    throw new UnusablePlanError("Too few walls could be made out. Try a sharper or more tightly cropped picture.");
  }

  const warnings = [...raw.notes];
  const xs = drawn.flatMap((w) => [w.start.x, w.end.x]);
  const ys = drawn.flatMap((w) => [w.start.y, w.end.y]);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);

  const scale = findScale(raw, right - left, warnings);
  const m = scale.metersPerPixel;
  const centerX = (left + right) / 2;
  const centerY = (top + bottom) / 2;
  const toSpot = (p: Pixel): Spot => ({ x: (p.x - centerX) * m, z: (p.y - centerY) * m });

  const openings = raw.openings
    .filter((o) => isFinitePoint(o.start) && isFinitePoint(o.end))
    .map((o) => ({ kind: o.kind, start: toSpot(o.start), end: toSpot(o.end) }));

  const traced = drawn.map((w): Wall => {
    const { start, end } = straighten(toSpot(w.start), toSpot(w.end));
    const thickness = w.thickness > 0 ? w.thickness * m : w.exterior ? 0.2 : 0.12;
    return {
      start,
      end,
      length: distance(start, end),
      thickness: clamp(thickness, 0.08, 0.5),
      exterior: w.exterior,
      extendStart: 0,
      extendEnd: 0,
      openings: [],
    };
  });
  const walls = joinWalls(openings.reduce(bridgeGap, traced));

  const unplaced = raw.openings.length - openings.filter((o) => placeOpening(walls, o.kind, o.start, o.end)).length;
  if (unplaced > 0) {
    warnings.push(`${unplaced} ${unplaced === 1 ? "door or window" : "doors or windows"} couldn't be matched to a wall and ${unplaced === 1 ? "was" : "were"} left out.`);
  }

  const rooms = raw.rooms
    .map((r) => {
      const corners = r.corners.filter(isFinitePoint).map(toSpot);
      return { name: r.name, kind: r.kind, corners, area: polygonArea(corners) };
    })
    .filter((r) => r.corners.length >= 3 && r.area > 0.3);

  return { walls, rooms, width: (right - left) * m, depth: (bottom - top) * m, scale, warnings, unplaced };
}

function findScale(raw: RawPlan, pixelWidth: number, warnings: string[]): Plan["scale"] {
  const spans = raw.dimensions
    .filter((d) => d.meters > 0 && isFinitePoint(d.start) && isFinitePoint(d.end))
    .map((d) => ({ ratio: d.meters / pixelDistance(d.start, d.end), pixels: pixelDistance(d.start, d.end) }))
    .filter((d) => d.pixels > 10)
    .sort((a, b) => a.ratio - b.ratio);

  if (spans.length > 0) {
    // Trust the long, overall measurements. Room sizes may run between wall faces
    // or wall middles, and across a small room that difference is large.
    const longest = Math.max(...spans.map((d) => d.pixels));
    const long = spans.filter((d) => d.pixels >= longest / 2);
    const half = totalPixels(long) / 2;
    let passed = 0;
    const middle = long.find((d) => (passed += d.pixels) >= half)!.ratio;
    const total = totalPixels(spans);
    const agreeing = totalPixels(spans.filter((d) => Math.abs(d.ratio / middle - 1) < 0.15));
    if (agreeing / total < 0.6) {
      warnings.push("The printed measurements don't agree with each other, so sizes may be off.");
    }
    return { metersPerPixel: middle, source: "measured" };
  }

  const guess = raw.estimated_width_meters ?? 0;
  const width = guess > 0 ? guess : 12;
  warnings.push("No measurements were found on the plan, so sizes are a guess.");
  return { metersPerPixel: width / Math.max(pixelWidth, 1), source: "estimated" };
}

/** Walls drawn within 3 degrees of square are almost always meant to be square. */
function straighten(start: Spot, end: Spot): { start: Spot; end: Spot } {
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

/**
 * Walls are sometimes traced in pieces, stopping at each side of an opening. That
 * leaves the opening with no wall to sit in, so run the wall across the gap.
 */
function bridgeGap(walls: Wall[], opening: { start: Spot; end: Spot }): Wall[] {
  const middle = { x: (opening.start.x + opening.end.x) / 2, z: (opening.start.z + opening.end.z) / 2 };
  const width = distance(opening.start, opening.end);
  if (width < MIN_OPENING || walls.some((w) => runsAlong(w, opening) && distanceToWall(middle, w) < BRIDGE_DISTANCE)) return walls;

  // The pieces on either side: in line with the opening and ending where it starts or stops.
  const pieces = walls.filter(
    (w) =>
      runsAlong(w, opening) &&
      [w.start, w.end].some((tip) => Math.min(distance(tip, opening.start), distance(tip, opening.end)) < BRIDGE_DISTANCE),
  );
  const longest = pieces.sort((a, b) => b.length - a.length)[0];
  if (!longest) return walls;

  const reach = [longest, ...pieces.slice(1), opening].flatMap((p) => [alongWall(p.start, longest), alongWall(p.end, longest)]);
  const [from, to] = [Math.min(...reach), Math.max(...reach)];
  const whole = { ...longest, start: pointOnWall(longest, from), end: pointOnWall(longest, to), length: to - from };
  return [...walls.filter((w) => !pieces.includes(w)), whole];
}

/** True if the line lies on the same endless line as the wall, give or take. */
function runsAlong(wall: Wall, line: { start: Spot; end: Spot }): boolean {
  return [line.start, line.end].every((p) => distance(p, pointOnWall(wall, alongWall(p, wall))) < BRIDGE_DISTANCE);
}

/**
 * Closes small gaps and trims small overshoots. Each wall end moves only along
 * its own line, to where that line crosses a neighbour, so walls stay straight.
 */
function joinWalls(walls: Wall[]): Wall[] {
  return walls.map((wall) => {
    const start = findJoin(wall, wall.start, walls);
    const end = findJoin(wall, wall.end, walls);
    const next = {
      ...wall,
      start: start?.at ?? wall.start,
      end: end?.at ?? wall.end,
      extendStart: start?.extend ?? 0,
      extendEnd: end?.extend ?? 0,
    };
    const length = distance(next.start, next.end);
    return length < 0.1 ? wall : { ...next, length };
  });
}

function findJoin(wall: Wall, tip: Spot, walls: Wall[]): { at: Spot; extend: number } | null {
  let best: { at: Spot; extend: number } | null = null;
  let bestMove = JOIN_DISTANCE;
  for (const other of walls) {
    if (other === wall) continue;
    const at = crossing(wall, other);
    if (!at) continue;
    const move = distance(at, tip);
    if (move > bestMove || distanceToWall(at, other) > JOIN_DISTANCE) continue;
    const isCorner = Math.min(distance(at, other.start), distance(at, other.end)) <= JOIN_DISTANCE;
    best = { at, extend: isCorner ? other.thickness / 2 : 0 };
    bestMove = move;
  }
  return best;
}

/** Where the endless lines through two walls cross, or null if they're nearly parallel. */
function crossing(a: Wall, b: Wall): Spot | null {
  const ax = (a.end.x - a.start.x) / a.length;
  const az = (a.end.z - a.start.z) / a.length;
  const bx = (b.end.x - b.start.x) / b.length;
  const bz = (b.end.z - b.start.z) / b.length;
  const cross = ax * bz - az * bx;
  if (Math.abs(cross) < 0.2) return null;
  const t = ((b.start.x - a.start.x) * bz - (b.start.z - a.start.z) * bx) / cross;
  return { x: a.start.x + ax * t, z: a.start.z + az * t };
}

function placeOpening(walls: Wall[], kind: Opening["kind"], start: Spot, end: Spot): boolean {
  const width = distance(start, end);
  if (width < MIN_OPENING) return false;
  const middle = { x: (start.x + end.x) / 2, z: (start.z + end.z) / 2 };

  let best: Wall | null = null;
  let bestGap = OPENING_REACH;
  for (const wall of walls) {
    const gap = distanceToWall(middle, wall);
    const parallel = Math.abs((wall.end.x - wall.start.x) * (end.x - start.x) + (wall.end.z - wall.start.z) * (end.z - start.z)) / (wall.length * width);
    if (parallel < 0.8 || gap > bestGap) continue;
    best = wall;
    bestGap = gap;
  }
  if (!best) return false;

  const a = alongWall(start, best);
  const b = alongWall(end, best);
  const from = clamp(Math.min(a, b), 0, best.length);
  const to = clamp(Math.max(a, b), 0, best.length);
  if (to - from < MIN_OPENING) return false;
  if (best.openings.some((o) => from < o.to && to > o.from)) return false;
  best.openings.push({ kind, from, to });
  best.openings.sort((p, q) => p.from - q.from);
  return true;
}

/** True if a reading has faults a more careful one might fix. */
export function looksWrong(raw: RawPlan): boolean {
  if (raw.problem) return false;
  try {
    return buildPlan(raw).unplaced > raw.openings.length * 0.1;
  } catch {
    return true;
  }
}

/** A solid block of a wall. Distances are along the wall, heights are from the floor. */
export type WallPiece = { material: "wall" | "glass"; from: number; to: number; bottom: number; top: number };

/** Splits a wall into the blocks left once its doors and windows are cut out. */
export function wallPieces(wall: Wall): WallPiece[] {
  const pieces: WallPiece[] = [];
  let at = -wall.extendStart;
  for (const o of wall.openings) {
    if (o.from > at) pieces.push({ material: "wall", from: at, to: o.from, bottom: 0, top: WALL_HEIGHT });
    if (o.kind === "window") {
      pieces.push({ material: "wall", from: o.from, to: o.to, bottom: 0, top: WINDOW_SILL });
      pieces.push({ material: "glass", from: o.from, to: o.to, bottom: WINDOW_SILL, top: DOOR_TOP });
    }
    pieces.push({ material: "wall", from: o.from, to: o.to, bottom: DOOR_TOP, top: WALL_HEIGHT });
    at = o.to;
  }
  const end = wall.length + wall.extendEnd;
  if (end > at) pieces.push({ material: "wall", from: at, to: end, bottom: 0, top: WALL_HEIGHT });
  return pieces;
}

export function pointOnWall(wall: Wall, along: number): Spot {
  const t = along / wall.length;
  return { x: wall.start.x + (wall.end.x - wall.start.x) * t, z: wall.start.z + (wall.end.z - wall.start.z) * t };
}

export function isInside(p: Spot, corners: Spot[]): boolean {
  let inside = false;
  for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
    const a = corners[i]!;
    const b = corners[j]!;
    if (a.z > p.z !== b.z > p.z && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

export function polygonArea(corners: Spot[]): number {
  let sum = 0;
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length]!;
    sum += a.x * b.z - b.x * a.z;
  });
  return Math.abs(sum) / 2;
}

function alongWall(p: Spot, wall: Wall): number {
  return ((p.x - wall.start.x) * (wall.end.x - wall.start.x) + (p.z - wall.start.z) * (wall.end.z - wall.start.z)) / wall.length;
}

export function distanceToWall(p: Spot, wall: Wall): number {
  return distance(p, pointOnWall(wall, clamp(alongWall(p, wall), 0, wall.length)));
}

export const distance = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
export const clamp = (n: number, low: number, high: number) => Math.min(Math.max(n, low), high);
const totalPixels = (spans: { pixels: number }[]) => spans.reduce((sum, d) => sum + d.pixels, 0);
const pixelDistance = (a: Pixel, b: Pixel) => Math.hypot(a.x - b.x, a.y - b.y);
const isFinitePoint = (p: Pixel) => Number.isFinite(p.x) && Number.isFinite(p.y);

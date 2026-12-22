import { clamp, distance, distanceToWall, isInside, pointOnWall, wallPieces, type Plan, type Spot } from "./build.ts";

/** Everything needed to stop someone walking through walls. */
export type Barrier = { start: Spot; end: Spot; length: number; halfThickness: number };

export const BODY_RADIUS = 0.18;
export const EYE_HEIGHT = 1.6;
export const HEAD_HEIGHT = 1.8;

export function findBarriers(plan: Plan): Barrier[] {
  return plan.walls.flatMap((wall) =>
    wallPieces(wall)
      .filter((p) => p.bottom < HEAD_HEIGHT)
      .map((p) => ({
        start: pointOnWall(wall, p.from),
        end: pointOnWall(wall, p.to),
        length: p.to - p.from,
        halfThickness: wall.thickness / 2,
      })),
  );
}

/** Moves a person, sliding along any wall they hit. */
export function step(from: Spot, move: Spot, barriers: Barrier[]): Spot {
  // Short hops, so a slow frame can't carry anyone through a thin wall.
  const hops = Math.max(1, Math.ceil(Math.hypot(move.x, move.z) / 0.05));
  let at = from;
  for (let i = 0; i < hops; i++) {
    at = { x: at.x + move.x / hops, z: at.z + move.z / hops };
    for (let pass = 0; pass < 3; pass++) {
      for (const b of barriers) at = pushOut(at, b);
    }
  }
  return at;
}

function pushOut(p: Spot, b: Barrier): Spot {
  const ux = (b.end.x - b.start.x) / b.length;
  const uz = (b.end.z - b.start.z) / b.length;
  const along = (p.x - b.start.x) * ux + (p.z - b.start.z) * uz;
  const across = -(p.x - b.start.x) * uz + (p.z - b.start.z) * ux;
  const nearAlong = clamp(along, 0, b.length);
  const nearAcross = clamp(across, -b.halfThickness, b.halfThickness);
  const dAlong = along - nearAlong;
  const dAcross = across - nearAcross;
  const gap = Math.hypot(dAlong, dAcross);
  if (gap >= BODY_RADIUS) return p;

  let nextAlong = along;
  let nextAcross = across;
  if (gap > 0) {
    nextAlong = nearAlong + (dAlong / gap) * BODY_RADIUS;
    nextAcross = nearAcross + (dAcross / gap) * BODY_RADIUS;
  } else {
    nextAcross = (across < 0 ? -1 : 1) * (b.halfThickness + BODY_RADIUS);
  }
  return {
    x: b.start.x + ux * nextAlong - uz * nextAcross,
    z: b.start.z + uz * nextAlong + ux * nextAcross,
  };
}

/** The most open spot in the largest room, facing the longest clear view. */
export function findStart(plan: Plan, barriers: Barrier[]): { at: Spot; heading: number } {
  const room = plan.rooms.filter((r) => r.kind !== "outdoor").sort((a, b) => b.area - a.area)[0];
  const at = room ? mostOpenSpot(room.corners, plan) : { x: 0, z: 0 };

  let heading = 0;
  let longest = -1;
  for (let i = 0; i < 24; i++) {
    const angle = (i / 24) * Math.PI * 2;
    const reach = clearDistance(at, angle, barriers);
    if (reach > longest) {
      longest = reach;
      heading = angle;
    }
  }
  return { at, heading };
}

function mostOpenSpot(corners: Spot[], plan: Plan): Spot {
  const xs = corners.map((c) => c.x);
  const zs = corners.map((c) => c.z);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  let best = corners[0]!;
  let bestGap = -1;
  for (let i = 1; i < 20; i++) {
    for (let j = 1; j < 20; j++) {
      const p = { x: left + ((right - left) * i) / 20, z: top + ((bottom - top) * j) / 20 };
      if (!isInside(p, corners)) continue;
      const gap = Math.min(...plan.walls.map((w) => distanceToWall(p, w)));
      if (gap > bestGap) {
        best = p;
        bestGap = gap;
      }
    }
  }
  return best;
}

/** Heading 0 looks up the page (towards -z); positive headings turn left. */
export function forward(heading: number): Spot {
  return { x: -Math.sin(heading), z: -Math.cos(heading) };
}

function clearDistance(from: Spot, heading: number, barriers: Barrier[]): number {
  const dir = forward(heading);
  for (let d = 0.2; d < 15; d += 0.2) {
    const p = { x: from.x + dir.x * d, z: from.z + dir.z * d };
    if (distance(p, pushAll(p, barriers)) > 0) return d;
  }
  // Nothing in the way for 15 m means looking out through a doorway, not across a room.
  return 0;
}

/** True if a person can stand here without touching anything. */
export const isClear = (p: Spot, barriers: Barrier[]) => pushAll(p, barriers) === p;

function pushAll(p: Spot, barriers: Barrier[]): Spot {
  for (const b of barriers) {
    const moved = pushOut(p, b);
    if (moved !== p) return moved;
  }
  return p;
}

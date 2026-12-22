import { distance, GLASS_THICKNESS, isInside, pointOnWall, wallPieces, WALL_HEIGHT, type Opening, type Plan, type Room, type Spot, type Wall } from "./build.ts";
import type { RoomKind } from "./schema.ts";
import { findRoof } from "./roof.ts";
import { BODY_RADIUS, EYE_HEIGHT, findStart, forward, HEAD_HEIGHT, isClear, step, type Barrier } from "./walk.ts";

/** A spot in the air. y is the height above the floor. */
export type Point = { x: number; y: number; z: number };

/** A door in from outside. `inward` is one metre long and `into` is null if nobody named the space behind it. */
export type FrontDoor = { wall: Wall; opening: Opening; middle: Spot; inward: Spot; into: Room | null };

export type Arrival = {
  /** Where you stand once you're in, and which way you face. */
  at: Spot;
  heading: number;
  /** Null if you come down into the room from above, as there's no way in through a door. */
  door: FrontDoor | null;
  /** The way of travel at the end of the flight, which through a door is straight in. */
  inward: Spot;
  /** The last part of the flight, from just above the walls to eye level. Null if there's no clear way down. */
  approach: Point[] | null;
  /** How many of those points come before the doorstep, or before the walls close in around you. */
  doorstep: number;
};

/** Anything this high is over the walls with room to spare. */
export const OVER_WALLS = WALL_HEIGHT + 0.3;
/** Closer than this, the camera would start to see through a wall. */
export const WALL_GAP = 0.15;
/** A wider door that leads nowhere in particular is most likely a garage's. */
const WIDEST_FRONT_DOOR = 2;
const USUAL_FRONT_DOOR = 1.4;

/** Lower is better. The first three are the order people expect; the rest only settle ties. */
const WELCOME: Partial<Record<RoomKind, number>> = { hallway: 0, living: 1, bedroom: 3, bathroom: 4, closet: 5 };
const ANY_OTHER_ROOM = 2;

/**
 * Plans don't say which door is the front one, so this lists the doors in from outside, likeliest
 * first. What lies on each side is measured, as walls are sometimes wrongly marked as outer or inner.
 */
export function findFrontDoors(plan: Plan): FrontDoor[] {
  const roof = findRoof(plan);
  const underRoof = (p: Spot) => roof.some((s) => p.x >= s.x && p.x <= s.x + s.width && p.z >= s.z && p.z <= s.z + s.depth);

  const found = plan.walls.flatMap((wall) =>
    wall.openings
      .filter((o) => o.kind === "door" && o.to - o.from > BODY_RADIUS * 2)
      .flatMap((opening) => {
        const middle = pointOnWall(wall, (opening.from + opening.to) / 2);
        const across = { x: -(wall.end.z - wall.start.z) / wall.length, z: (wall.end.x - wall.start.x) / wall.length };
        const back = { x: -across.x, z: -across.z };
        const look = (way: Spot) => {
          // Rooms may be traced along the walls' faces or their middles, so look a little way off first.
          const spots = [0.3, 0.15, 0.5].map((d) => away(middle, way, wall.thickness / 2 + d));
          const room = spots.flatMap((p) => plan.rooms.find((r) => isInside(p, r.corners)) ?? [])[0] ?? null;
          return { way, room, indoors: room ? room.kind !== "outdoor" : underRoof(spots[0]!) };
        };
        const [one, other] = [look(across), look(back)];
        if (one.indoors === other.indoors) return [];
        const [inside, outside] = one.indoors ? [one, other] : [other, one];
        const width = opening.to - opening.from;
        if (inside.room?.kind === "garage" || (!inside.room && width > WIDEST_FRONT_DOOR)) return [];

        const door: FrontDoor = { wall, opening, middle, inward: inside.way, into: inside.room };
        const welcome = (inside.room && WELCOME[inside.room.kind]) ?? ANY_OTHER_ROOM;
        // Doors off a patio or balcony come last. Of two alike, the wide one is often a patio
        // door, and plans are usually drawn with the front at the bottom.
        return [{ door, rank: [outside.room ? 1 : 0, welcome, width > USUAL_FRONT_DOOR ? 1 : 0, -middle.z] }];
      }),
  );
  return found
    .sort((a, b) => a.rank.map((n, i) => n - b.rank[i]!).find((d) => d !== 0) ?? 0)
    .map((f) => f.door);
}

/**
 * Where to stand after coming in, and the way there. `barriers` is everything that can't be walked
 * through. If the likeliest door is blocked the next is tried, and failing them all you arrive at
 * the usual starting spot from above.
 */
export function planArrival(plan: Plan, barriers: Barrier[]): Arrival {
  const blocks = wallBlocks(plan);
  for (const door of findFrontDoors(plan)) {
    const at = findLanding(door, barriers);
    const way = at && findApproach(door, at, plan, blocks, barriers);
    if (way) return { at, heading: faceIn(at, door.inward, barriers), door, inward: door.inward, ...way };
  }

  const start = findStart(plan, barriers);
  // Taking no step at all still moves you clear of anything standing there.
  const at = step(start.at, { x: 0, z: 0 }, barriers);
  const inward = forward(start.heading);
  return { at, heading: start.heading, door: null, inward, ...(findDescent(at, inward, plan, blocks, barriers) ?? { approach: null, doorstep: 0 }) };
}

/** A step or so inside the door, or less if something is in the way. Null if you can't get in at all. */
export function findLanding(door: FrontDoor, barriers: Barrier[]): Spot | null {
  const half = door.wall.thickness / 2;
  const canWalkTo = (reach: number) => {
    for (let d = -half - 0.2; d < reach; d += 0.05) if (!isClear(away(door.middle, door.inward, d), barriers)) return false;
    return isClear(away(door.middle, door.inward, reach), barriers);
  };
  const reach = [1.2, 1, 0.8, 0.6, 0.4, 0.25].map((d) => half + d).find((d) => canWalkTo(d) && (!door.into || isInside(away(door.middle, door.inward, d), door.into.corners)));
  return reach === undefined ? null : away(door.middle, door.inward, reach);
}

/** Into the home, turned a little towards the longer view, or a lot if a wall is close ahead. */
function faceIn(at: Spot, inward: Spot, barriers: Barrier[]): number {
  const ahead = headingOf(inward);
  const view = (heading: number) => {
    let d = 0;
    while (d < 8 && isClear(away(at, forward(heading), d), barriers)) d += 0.1;
    return d;
  };
  const turns = [0, 20, -20, 40, -40, ...(view(ahead) < 2 ? [65, -65, 90, -90] : [])].map((degrees) => ahead + (degrees * Math.PI) / 180);
  return turns.reduce((best, turn) => (view(turn) > view(best) + 0.5 ? turn : best));
}

/** Swoops down in front of the door and straight in. Where another wing is close by, it comes down more steeply. */
function findApproach(door: FrontDoor, at: Spot, plan: Plan, blocks: Block[], barriers: Barrier[]) {
  const face = door.wall.thickness / 2;
  for (const run of [4.5, 3.5, 2.5, 1.8, 1.2, 0.8, 0.5]) {
    const level = Math.min(0.6, run / 2);
    const doorstep = away(door.middle, door.inward, -face - level);
    const down = swoop(doorstep, door.inward, run - level);
    const approach = [...down, ...line({ ...doorstep, y: EYE_HEIGHT }, { ...at, y: EYE_HEIGHT }).slice(1)];
    // Coming down inside another wing and out through its open door would mean going through its ceiling.
    const throughRoom = down.some((p) => p.y < OVER_WALLS && plan.rooms.some((r) => r.kind !== "outdoor" && isInside(p, r.corners)));
    if (!throughRoom && isOpen(approach, blocks, barriers)) return { approach, doorstep: down.length - 1 };
  }
  return null;
}

/** Comes down into a room from above, drifting forwards if there's space for it. */
function findDescent(at: Spot, inward: Spot, plan: Plan, blocks: Block[], barriers: Barrier[]) {
  for (const run of [1.5, 1, 0.6, 0.3, 0]) {
    const approach = swoop(at, inward, run);
    const room = plan.rooms.find((r) => isInside(at, r.corners));
    if (room && !approach.every((p) => isInside(p, room.corners))) continue;
    if (isOpen(approach, blocks, barriers)) return { approach, doorstep: approach.findIndex((p) => p.y < WALL_HEIGHT + 0.1) };
  }
  return null;
}

/** A curve that starts over the walls, `run` metres back, and levels out at eye height. */
function swoop(end: Spot, inward: Spot, run: number): Point[] {
  const start = away(end, inward, -run);
  const bend = away(end, inward, -run * 0.45);
  return curve([{ ...start, y: OVER_WALLS }, { ...bend, y: EYE_HEIGHT }, { ...end, y: EYE_HEIGHT }]);
}

const isOpen = (path: Point[], blocks: Block[], barriers: Barrier[]) =>
  path.every((p) => gapToWalls(p, blocks) >= WALL_GAP && (p.y > HEAD_HEIGHT || isClear(p, barriers)));

/** One solid or glass part of a wall, as a box in the room. */
export type Block = { origin: Spot; along: Spot; from: number; to: number; bottom: number; top: number; half: number };

export function wallBlocks(plan: Plan): Block[] {
  return plan.walls.flatMap((wall) => {
    const along = { x: (wall.end.x - wall.start.x) / wall.length, z: (wall.end.z - wall.start.z) / wall.length };
    // A pane is far thinner than its wall, and the camera can be in the recess in front of it.
    const half = (material: "wall" | "glass") => (material === "glass" ? GLASS_THICKNESS : wall.thickness) / 2;
    return wallPieces(wall).map(({ material, from, to, bottom, top }) => ({ origin: wall.start, along, from, to, bottom, top, half: half(material) }));
  });
}

/** How far a point is from a block, or 0 inside it. */
function gapTo(b: Block, p: Point): number {
  const [x, z] = [p.x - b.origin.x, p.z - b.origin.z];
  const along = x * b.along.x + z * b.along.z;
  const across = Math.abs(z * b.along.x - x * b.along.z);
  return Math.hypot(Math.max(b.from - along, along - b.to, 0), Math.max(b.bottom - p.y, p.y - b.top, 0), Math.max(across - b.half, 0));
}

/** How far a point is from the nearest part of a wall, or 0 inside one. */
export const gapToWalls = (p: Point, blocks: Block[]) => blocks.reduce((nearest, b) => Math.min(nearest, gapTo(b, p)), Infinity);

/** The closest that a straight move comes to any part of a wall. Checking points along it could miss a corner between them. */
export function gapAlong(a: Point, b: Point, blocks: Block[]): number {
  const middle = between(a, b, 0.5);
  const reach = Math.hypot(a.x - middle.x, a.y - middle.y, a.z - middle.z);
  let nearest = Infinity;
  for (const block of blocks) {
    if (gapTo(block, middle) - reach >= nearest) continue;
    // Along a straight line, the gap to a box only ever shrinks and then grows, so close in on the smallest.
    let [from, to] = [0, 1];
    for (let i = 0; i < 40; i++) {
      const third = (to - from) / 3;
      if (gapTo(block, between(a, b, from + third)) <= gapTo(block, between(a, b, to - third))) to -= third;
      else from += third;
    }
    nearest = Math.min(nearest, gapTo(block, a), gapTo(block, b), gapTo(block, between(a, b, (from + to) / 2)));
  }
  return nearest;
}

/** A Bézier curve, as points close enough together to pass for one. It never leaves the space between its handles. */
export function curve(handles: Point[]): Point[] {
  const length = handles.slice(1).reduce((sum, h, i) => sum + Math.hypot(distance(h, handles[i]!), h.y - handles[i]!.y), 0);
  const steps = Math.min(400, Math.max(8, Math.ceil(length / 0.05)));
  return Array.from({ length: steps + 1 }, (_, i) => {
    let points = handles;
    while (points.length > 1) points = points.slice(1).map((b, j) => between(points[j]!, b, i / steps));
    return points[0]!;
  });
}

export const line = (a: Point, b: Point) => curve([a, b]);
export const between = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
export const headingOf = (way: Spot) => Math.atan2(-way.x, -way.z);
const away = (from: Spot, way: Spot, by: number): Spot => ({ x: from.x + way.x * by, z: from.z + way.z * by });

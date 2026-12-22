import { itemAt } from "../item-at.ts";
import { isInside } from "./geometry.ts";
import type { Spot } from "./geometry.ts";
import type { Opening, Plan, Room, Wall } from "./model.ts";
import { away } from "./path.ts";
import { findRoof } from "./roof.ts";
import type { Slab } from "./roof.ts";
import type { RoomKind } from "./schema.ts";
import { BODY_RADIUS } from "./walk.ts";
import { pointOnWall } from "./walls.ts";

export type FrontDoor = { wall: Wall; opening: Opening; middle: Spot; inward: Spot; into: Room | null };

type Side = { way: Spot; room: Room | null; isIndoors: boolean };
type Candidate = { door: FrontDoor; rank: number[] };

const WIDEST_FRONT_DOOR = 2;
const USUAL_FRONT_DOOR = 1.4;
const LOOK_DISTANCES = [0.3, 0.15, 0.5];
const WELCOME = new Map<RoomKind, number>([
  ["hallway", 0],
  ["living", 1],
  ["bedroom", 3],
  ["bathroom", 4],
  ["closet", 5],
]);
const ANY_OTHER_ROOM = 2;

export function findFrontDoors(plan: Plan): FrontDoor[] {
  const roof = findRoof(plan);
  const candidates = plan.walls.flatMap((wall) =>
    wall.openings
      .filter(({ kind, from, to }) => kind === "door" && to - from > BODY_RADIUS * 2)
      .map((opening) => considerDoor(wall, opening, { plan, roof })),
  );
  return candidates
    .filter((candidate) => candidate !== null)
    .toSorted((first, second) => compareRanks(first.rank, second.rank))
    .map(({ door }) => door);
}

function considerDoor(wall: Wall, opening: Opening, home: { plan: Plan; roof: Slab[] }): Candidate | null {
  const middle = pointOnWall(wall, (opening.from + opening.to) / 2);
  const across = {
    x: -(wall.end.z - wall.start.z) / wall.length,
    z: (wall.end.x - wall.start.x) / wall.length,
  };
  const sides = [across, { x: -across.x, z: -across.z }].map((way) => lookThrough(way, middle, wall, home));
  const inside = sides.find(({ isIndoors }) => isIndoors);
  const outside = sides.find(({ isIndoors }) => !isIndoors);
  const width = opening.to - opening.from;
  if (!inside || !outside || isGarageDoor(inside.room, width)) {
    return null;
  }
  return {
    door: { wall, opening, middle, inward: inside.way, into: inside.room },
    rank: [outside.room ? 1 : 0, welcomeOf(inside.room), width > USUAL_FRONT_DOOR ? 1 : 0, -middle.z],
  };
}

function lookThrough(way: Spot, middle: Spot, wall: Wall, { plan, roof }: { plan: Plan; roof: Slab[] }): Side {
  const spots = LOOK_DISTANCES.map((reach) => away(middle, way, wall.thickness / 2 + reach));
  const room = spots.map((spot) => plan.rooms.find(({ corners }) => isInside(spot, corners))).find(Boolean) ?? null;
  return { way, room, isIndoors: room ? room.kind !== "outdoor" : isUnderRoof(itemAt(spots, 0), roof) };
}

function isUnderRoof({ x, z }: Spot, roof: Slab[]): boolean {
  return roof.some((slab) => x >= slab.x && x <= slab.x + slab.width && z >= slab.z && z <= slab.z + slab.depth);
}

function isGarageDoor(room: Room | null, width: number): boolean {
  return room ? room.kind === "garage" : width > WIDEST_FRONT_DOOR;
}

function welcomeOf(room: Room | null): number {
  return (room && WELCOME.get(room.kind)) ?? ANY_OTHER_ROOM;
}

function compareRanks(first: number[], second: number[]): number {
  return first.map((value, index) => value - itemAt(second, index)).find((difference) => difference !== 0) ?? 0;
}

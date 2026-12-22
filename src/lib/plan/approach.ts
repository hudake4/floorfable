import type { FrontDoor } from "./front-doors.ts";
import { isInside } from "./geometry.ts";
import type { Spot } from "./geometry.ts";
import type { Plan } from "./model.ts";
import { away, curve, line } from "./path.ts";
import type { Point } from "./path.ts";
import { EYE_HEIGHT, HEAD_HEIGHT, isClear } from "./walk.ts";
import type { Barrier } from "./walk.ts";
import { gapToWalls, OVER_WALLS, WALL_GAP } from "./wall-gaps.ts";
import type { Block } from "./wall-gaps.ts";
import { WALL_HEIGHT } from "./walls.ts";

export type Approach = { approach: Point[]; doorstep: number };
export type Surroundings = { plan: Plan; blocks: Block[]; barriers: Barrier[] };

const DOOR_RUNS = [4.5, 3.5, 2.5, 1.8, 1.2, 0.8, 0.5];
const DESCENT_RUNS = [1.5, 1, 0.6, 0.3, 0];
const LONGEST_LEVEL_PART = 0.6;

export function findApproach(door: FrontDoor, at: Spot, surroundings: Surroundings): Approach | null {
  for (const run of DOOR_RUNS) {
    const level = Math.min(LONGEST_LEVEL_PART, run / 2);
    const doorstep = away(door.middle, door.inward, -door.wall.thickness / 2 - level);
    const down = swoop(doorstep, door.inward, run - level);
    const walkIn = line({ ...doorstep, y: EYE_HEIGHT }, { ...at, y: EYE_HEIGHT });
    const approach = [...down, ...walkIn.slice(1)];
    if (!dropsThroughCeiling(down, surroundings.plan) && isOpen(approach, surroundings)) {
      return { approach, doorstep: down.length - 1 };
    }
  }
  return null;
}

export function findDescent(at: Spot, inward: Spot, surroundings: Surroundings): Approach | null {
  const room = surroundings.plan.rooms.find(({ corners }) => isInside(at, corners));
  for (const run of DESCENT_RUNS) {
    const approach = swoop(at, inward, run);
    const staysInRoom = !room || approach.every((point) => isInside(point, room.corners));
    if (staysInRoom && isOpen(approach, surroundings)) {
      return { approach, doorstep: approach.findIndex(({ y }) => y < WALL_HEIGHT + 0.1) };
    }
  }
  return null;
}

function swoop(end: Spot, inward: Spot, run: number): Point[] {
  return curve([
    { ...away(end, inward, -run), y: OVER_WALLS },
    { ...away(end, inward, -run * 0.45), y: EYE_HEIGHT },
    { ...end, y: EYE_HEIGHT },
  ]);
}

function dropsThroughCeiling(path: Point[], plan: Plan): boolean {
  const indoorRooms = plan.rooms.filter(({ kind }) => kind !== "outdoor");
  return path.some((point) => point.y < OVER_WALLS && indoorRooms.some(({ corners }) => isInside(point, corners)));
}

function isOpen(path: Point[], { blocks, barriers }: Surroundings): boolean {
  return path.every(
    (point) => gapToWalls(point, blocks) >= WALL_GAP && (point.y > HEAD_HEIGHT || isClear(point, barriers)),
  );
}

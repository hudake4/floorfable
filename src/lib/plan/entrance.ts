import { findApproach, findDescent } from "./approach.ts";
import type { Approach } from "./approach.ts";
import { findFrontDoors } from "./front-doors.ts";
import type { FrontDoor } from "./front-doors.ts";
import { isInside } from "./geometry.ts";
import type { Spot } from "./geometry.ts";
import type { Plan } from "./model.ts";
import { away, headingOf } from "./path.ts";
import { findStart, forward, isClear, step } from "./walk.ts";
import type { Barrier } from "./walk.ts";
import { wallBlocks } from "./wall-gaps.ts";

type NoApproach = { approach: null; doorstep: number };
export type Arrival = { at: Spot; heading: number; door: FrontDoor | null; inward: Spot } & (Approach | NoApproach);

const LANDING_DISTANCES = [1.2, 1, 0.8, 0.6, 0.4, 0.25];
const LANDING_STEP = 0.05;
const RUN_UP = 0.2;
const LONGEST_VIEW = 8;
const VIEW_STEP = 0.1;
const SHORT_VIEW = 2;
const SMALL_TURNS = [0, 20, -20, 40, -40];
const LARGE_TURNS = [65, -65, 90, -90];
const WORTH_TURNING_FOR = 0.5;

export function planArrival(plan: Plan, barriers: Barrier[]): Arrival {
  const surroundings = { plan, blocks: wallBlocks(plan), barriers };
  for (const door of findFrontDoors(plan)) {
    const at = findLanding(door, barriers);
    const approach = at && findApproach(door, at, surroundings);
    if (approach) {
      return { at, heading: faceIn(at, door.inward, barriers), door, inward: door.inward, ...approach };
    }
  }

  const start = findStart(plan, barriers);
  const at = step(start.at, { x: 0, z: 0 }, barriers);
  const inward = forward(start.heading);
  const descent = findDescent(at, inward, surroundings) ?? { approach: null, doorstep: 0 };
  return { at, heading: start.heading, door: null, inward, ...descent };
}

export function findLanding({ wall, middle, inward, into }: FrontDoor, barriers: Barrier[]): Spot | null {
  const halfWall = wall.thickness / 2;
  const spotAt = (reach: number): Spot => away(middle, inward, reach);
  const canWalkTo = (end: number): boolean => {
    for (let reach = -halfWall - RUN_UP; reach < end; reach += LANDING_STEP) {
      if (!isClear(spotAt(reach), barriers)) {
        return false;
      }
    }
    return isClear(spotAt(end), barriers);
  };
  const landing = LANDING_DISTANCES.map((reach) => halfWall + reach).find(
    (reach) => canWalkTo(reach) && (!into || isInside(spotAt(reach), into.corners)),
  );
  return landing === undefined ? null : spotAt(landing);
}

function faceIn(at: Spot, inward: Spot, barriers: Barrier[]): number {
  const ahead = headingOf(inward);
  const viewOf = (heading: number): number => measureView(at, forward(heading), barriers);
  const turns = viewOf(ahead) < SHORT_VIEW ? [...SMALL_TURNS, ...LARGE_TURNS] : SMALL_TURNS;
  let best = ahead;
  for (const turn of turns) {
    const heading = ahead + (turn * Math.PI) / 180;
    if (viewOf(heading) > viewOf(best) + WORTH_TURNING_FOR) {
      best = heading;
    }
  }
  return best;
}

function measureView(from: Spot, way: Spot, barriers: Barrier[]): number {
  let reach = 0;
  while (reach < LONGEST_VIEW && isClear(away(from, way, reach), barriers)) {
    reach += VIEW_STEP;
  }
  return reach;
}

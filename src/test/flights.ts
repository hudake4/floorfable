import { CASES } from "../../scripts/eval/cases.ts";
import { buildPlan } from "../lib/plan/build.ts";
import { planArrival } from "../lib/plan/entrance.ts";
import type { Arrival } from "../lib/plan/entrance.ts";
import { FLIGHT_SECONDS, planFlight } from "../lib/plan/flight.ts";
import type { Flight, FlightPose, Pose } from "../lib/plan/flight.ts";
import type { Spot } from "../lib/plan/geometry.ts";
import type { Plan } from "../lib/plan/model.ts";
import type { Point } from "../lib/plan/path.ts";
import { surroundingsOf } from "../lib/plan/surroundings.ts";
import type { Surroundings } from "../lib/plan/surroundings.ts";
import { courtyard, threeRooms } from "./homes.ts";

type TestHome = { name: string; plan: Plan };
type Flown = { from: Pose; arrival: Arrival; poses: FlightPose[] };

export const STEPS = 1500;
export const WALKING_FOV = 70;
export const NO_WAY_IN = threeRooms([]);
export const TEST_HOMES: TestHome[] = [
  ...[...CASES].map(([name, { plan }]) => ({ name, plan: buildPlan(plan) })),
  { name: "narrow court", plan: courtyard(1.4) },
  { name: "wide court", plan: courtyard(4) },
  { name: "narrow court, door in its side", plan: courtyard(1.4, "side") },
  { name: "wide court, door in its side", plan: courtyard(3, "side") },
  { name: "no way in", plan: NO_WAY_IN },
  { name: "only a garage door", plan: threeRooms([[7.3, 6, 9.7, 6]]) },
];

export function orbit(reach: number, polar: number, azimuth: number): Pose {
  return {
    x: reach * Math.sin(polar) * Math.sin(azimuth),
    y: reach * Math.cos(polar),
    z: reach * Math.sin(polar) * Math.cos(azimuth),
    heading: azimuth,
    pitch: polar - Math.PI / 2,
    fov: 40,
  };
}

export function lookFrom({ x, y, z }: Point): Pose {
  return { x, y, z, heading: 2, pitch: -0.1, fov: 40 };
}

export function arriveAt(plan: Plan): Arrival {
  return planArrival(surroundingsOf(plan, []));
}

export function flightFrom({ blocks }: Surroundings, arrival: Arrival, from: Pose): Flight {
  const flight = planFlight(blocks, arrival, from, WALKING_FOV);
  if (!flight) {
    throw new Error("Every test home has a way in.");
  }
  return flight;
}

export function fly(plan: Plan, from: Pose): Flown {
  return flyIn(surroundingsOf(plan, []), from);
}

export function flyIn(surroundings: Surroundings, from: Pose, steps = STEPS): Flown {
  const arrival = planArrival(surroundings);
  const flight = flightFrom(surroundings, arrival, from);
  const poses = Array.from({ length: steps + 1 }, (_, index) => flight.poseAt((index / steps) * FLIGHT_SECONDS));
  return { from, arrival, poses };
}

export function findDoorway(plan: Plan): Spot {
  const { door } = arriveAt(plan);
  if (!door) {
    throw new Error("This home has no way in through a door.");
  }
  return door.middle;
}

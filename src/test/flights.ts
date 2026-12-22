import { CASES } from "../../scripts/eval/cases.ts";
import { buildPlan } from "../lib/plan/build.ts";
import { planArrival } from "../lib/plan/entrance.ts";
import type { Arrival } from "../lib/plan/entrance.ts";
import { FLIGHT_SECONDS, planFlight } from "../lib/plan/flight.ts";
import type { Flight, FlightPose, Pose } from "../lib/plan/flight.ts";
import type { Spot } from "../lib/plan/geometry.ts";
import type { Plan } from "../lib/plan/model.ts";
import type { Point } from "../lib/plan/path.ts";
import { findBarriers } from "../lib/plan/walk.ts";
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

const VIEWS = [0.001, 0.6, 1.2, Math.PI / 2.1].flatMap((polar) =>
  [0, 1, 2, 3, 4, 5, 6].flatMap((azimuth) => [8, 26, 60].map((reach) => orbit(reach, polar, azimuth))),
);

function orbit(reach: number, polar: number, azimuth: number): Pose {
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
  return planArrival(plan, findBarriers(plan));
}

export function flightFrom(plan: Plan, arrival: Arrival, from: Pose): Flight {
  const flight = planFlight(plan, arrival, from, WALKING_FOV);
  if (!flight) {
    throw new Error("Every test home has a way in.");
  }
  return flight;
}

export function fly(plan: Plan, from: Pose): Flown {
  const arrival = arriveAt(plan);
  const flight = flightFrom(plan, arrival, from);
  const poses = Array.from({ length: STEPS + 1 }, (_, index) => flight.poseAt((index / STEPS) * FLIGHT_SECONDS));
  return { from, arrival, poses };
}

export function findDoorway(plan: Plan): Spot {
  const { door } = arriveAt(plan);
  if (!door) {
    throw new Error("This home has no way in through a door.");
  }
  return door.middle;
}

export const FLOWN_HOMES = TEST_HOMES.map(({ name, plan }) => ({
  name,
  plan,
  flights: VIEWS.map((from) => fly(plan, from)),
}));

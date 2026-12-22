import { itemAt } from "../item-at.ts";
import { climbOverWalls } from "./climb.ts";
import type { Arrival } from "./entrance.ts";
import { clamp } from "./geometry.ts";
import { away, between, curve, headingOf, spanOf } from "./path.ts";
import type { Point } from "./path.ts";
import { EYE_HEIGHT } from "./walk.ts";
import type { Block } from "./wall-gaps.ts";
import { WALL_HEIGHT } from "./walls.ts";

export type Pose = Point & { heading: number; pitch: number; fov: number };
export type FlightPose = Pose & { progress: number; climbing: boolean };
export type Flight = { poseAt: (seconds: number) => FlightPose };

type Route = { path: Point[]; times: number[]; total: number };
type Milestones = { climbed: number; approaching: number; doorstep: number };

export const FLIGHT_SECONDS = 3;
const GROUND_PACE = 1.6;
const EXTRA_PACE_PER_METER = 0.7;
const FOCUS_DISTANCE = 2.5;
const DEGREE = Math.PI / 180;

export function planFlight(blocks: Block[], arrival: Arrival, from: Pose, fov: number): Flight | null {
  const { approach } = arrival;
  if (!approach) {
    return null;
  }
  const climb = climbOverWalls({ x: from.x, y: from.y, z: from.z }, blocks);
  const route = timeRoute([...climb, ...crossOver(climb, approach).slice(1), ...approach.slice(1)]);
  const timeAt = (index: number): number => itemAt(route.times, index) / route.total;
  const approachStart = route.path.length - approach.length;
  const milestones = {
    climbed: timeAt(climb.length - 1),
    approaching: timeAt(approachStart),
    doorstep: timeAt(approachStart + arrival.doorstep),
  };

  return {
    poseAt: (seconds) => {
      const progress = ease(seconds / FLIGHT_SECONDS);
      const at = pointOnRoute(route, progress);
      return {
        ...at,
        heading: headingAt(progress, milestones, { from: from.heading, arrival }),
        pitch: from.pitch + (pitchTowards(at, arrival, fov) - from.pitch) * ease(progress / lookUpBy(milestones)),
        fov: from.fov + (fov - from.fov) * progress,
        progress,
        climbing: progress < milestones.climbed,
      };
    },
  };
}

function crossOver(climb: Point[], approach: Point[]): Point[] {
  const top = itemAt(climb, -1);
  const over = itemAt(approach, 0);
  const next = itemAt(approach, 1);
  const span = spanOf(top, over);
  const meet = between(over, next, -(span * 0.35) / spanOf(over, next));
  const leave = climb.length > 1 ? { ...top, y: top.y + span * 0.3 } : between(top, over, 0.25);
  return curve([top, leave, meet, over]);
}

function timeRoute(path: Point[]): Route {
  let total = 0;
  const times = path.map((point, index) => {
    const previous = itemAt(path, Math.max(0, index - 1));
    const height = Math.max(0, (previous.y + point.y) / 2 - EYE_HEIGHT);
    total += spanOf(previous, point) / (GROUND_PACE + height * EXTRA_PACE_PER_METER);
    return total;
  });
  return { path, times, total };
}

function pointOnRoute({ path, times, total }: Route, progress: number): Point {
  const time = progress * total;
  const reached = times.findIndex((passed, index) => index > 0 && passed >= time);
  const next = reached === -1 ? path.length - 1 : reached;
  const start = itemAt(times, next - 1);
  const duration = itemAt(times, next) - start;
  const share = duration === 0 ? 0 : clamp((time - start) / duration, 0, 1);
  return between(itemAt(path, next - 1), itemAt(path, next), share);
}

function headingAt(
  progress: number,
  { doorstep }: Milestones,
  { from, arrival }: { from: number; arrival: Arrival },
): number {
  const ahead = headingOf(arrival.inward);
  const turnToDoor = shorterTurn(from, ahead) * ease(progress / doorstep);
  const turnInside = shorterTurn(ahead, arrival.heading) * ease((progress - doorstep) / (1 - doorstep));
  return from + turnToDoor + turnInside;
}

function pitchTowards(at: Point, arrival: Arrival, fov: number): number {
  if (!arrival.door) {
    return -(fov / 2 + 8) * DEGREE * ease((at.y - EYE_HEIGHT) / (WALL_HEIGHT - EYE_HEIGHT));
  }
  const focus = away(arrival.at, arrival.inward, FOCUS_DISTANCE);
  return Math.atan2(EYE_HEIGHT - at.y, Math.hypot(focus.x - at.x, focus.z - at.z));
}

function lookUpBy({ approaching, doorstep }: Milestones): number {
  return Math.max(approaching, doorstep * 0.6);
}

function ease(share: number): number {
  const progress = clamp(share, 0, 1);
  return progress * progress * (3 - 2 * progress);
}

function shorterTurn(from: number, to: number): number {
  const turn = (to - from) % (Math.PI * 2);
  if (turn > Math.PI) {
    return turn - Math.PI * 2;
  }
  return turn < -Math.PI ? turn + Math.PI * 2 : turn;
}

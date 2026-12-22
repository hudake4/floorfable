import { clamp, WALL_HEIGHT, type Plan } from "./build.ts";
import { between, curve, gapAlong, gapToWalls, headingOf, line, OVER_WALLS, wallBlocks, WALL_GAP, type Arrival, type Point } from "./entrance.ts";
import { EYE_HEIGHT } from "./walk.ts";

/** Where the camera is and how it looks. Angles are in radians, except `fov`, which is in degrees like the camera's. */
export type Pose = Point & { heading: number; pitch: number; fov: number };

export type Flight = {
  /** `progress` runs from 0 to 1. `climbing` is true while a camera that started low gets above the walls. */
  poseAt: (seconds: number) => Pose & { progress: number; climbing: boolean };
};

export const FLIGHT_SECONDS = 3;

/** One move from wherever the camera is to eye level inside the home. Null if there's no clear way down. */
export function planFlight(plan: Plan, arrival: Arrival, from: Pose, fov: number): Flight | null {
  const { approach, inward } = arrival;
  if (!approach) return null;

  const rise = wayUp(from, plan);
  const top = rise.at(-1)!;
  const over = approach[0]!;
  // Leave smoothly, and meet the approach in the direction it sets off in.
  const span = Math.hypot(over.x - top.x, over.y - top.y, over.z - top.z);
  const next = approach[1]!;
  const back = (span * 0.35) / Math.hypot(next.x - over.x, next.y - over.y, next.z - over.z);
  const meet = between(over, next, -back);
  const leave = rise.length > 1 ? { ...top, y: top.y + span * 0.3 } : between(top, over, 0.25);
  const path = [...rise, ...curve([top, leave, meet, over]).slice(1), ...approach.slice(1)];

  // High up, the same distance looks shorter. Going slower near the ground leaves time to see the door.
  const passed = [0];
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1]!, path[i]!];
    const pace = 1.6 + Math.max(0, (a.y + b.y) / 2 - EYE_HEIGHT) * 0.7;
    passed.push(passed[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / pace);
  }
  const total = passed.at(-1)!;
  const approaching = passed[path.length - approach.length]! / total;
  const doorstep = passed[path.length - approach.length + arrival.doorstep]! / total;
  const climbed = passed[rise.length - 1]! / total;

  const ahead = headingOf(inward);
  const turnToDoor = turn(from.heading, ahead);
  const turnInside = turn(ahead, arrival.heading);
  const focus = { x: arrival.at.x + inward.x * 2.5, z: arrival.at.z + inward.z * 2.5 };

  return {
    poseAt(seconds) {
      const progress = ease(seconds / FLIGHT_SECONDS);
      let i = 1;
      while (i < path.length - 1 && passed[i]! < progress * total) i++;
      const at = between(path[i - 1]!, path[i]!, clamp((progress * total - passed[i - 1]!) / (passed[i]! - passed[i - 1]! || 1), 0, 1));

      // Heading and pitch change separately, which keeps the horizon level and can't flip the view.
      const settled = ease(progress / doorstep);
      const heading = from.heading + turnToDoor * settled + turnInside * ease((progress - doorstep) / (1 - doorstep));
      const down = arrival.door
        ? Math.atan2(EYE_HEIGHT - at.y, Math.hypot(focus.x - at.x, focus.z - at.z))
        : // Look at the floor until you're below the ceiling, so you never see it appear.
          -(fov / 2 + 8) * (Math.PI / 180) * ease((at.y - EYE_HEIGHT) / (WALL_HEIGHT - EYE_HEIGHT));
      return {
        ...at,
        heading,
        // Look up at the door in good time, or most of what you'd see is the ground in front of it.
        pitch: from.pitch + (down - from.pitch) * ease(progress / Math.max(approaching, doorstep * 0.6)),
        fov: from.fov + (fov - from.fov) * progress,
        progress,
        climbing: progress < climbed,
      };
    },
  };
}

/** Zooming in or panning can leave the camera down among the walls. This gets it out over them. */
function wayUp(from: Point, plan: Plan): Point[] {
  const start = { x: from.x, y: from.y, z: from.z };
  if (from.y >= OVER_WALLS) return [start];
  const blocks = wallBlocks(plan);
  const over = (p: Point) => ({ ...p, y: OVER_WALLS });
  // The camera sees through anything right in front of it, so it needs room to spare. If it
  // starts closer to a wall than that, it mustn't get closer still.
  const spare = Math.min(WALL_GAP, gapToWalls(start, blocks) - 1e-6);
  if (gapAlong(start, over(start), blocks) >= WALL_GAP) return line(start, over(start));
  // Under the top of a door or window, or against a wall: step away from it first.
  // Where it's too tight to climb with room to spare, take the first way that touches nothing.
  for (const gap of [WALL_GAP, spare]) {
    for (const reach of [0.15, 0.3, 0.5, 0.75, 1, 1.5]) {
      for (let i = 0; i < 16; i++) {
        const aside = { ...start, x: start.x + Math.cos((i * Math.PI) / 8) * reach, z: start.z + Math.sin((i * Math.PI) / 8) * reach };
        // Zoomed right into a wall, any short way out will do.
        if (gapAlong(aside, over(aside), blocks) >= gap && gapAlong(start, aside, blocks) >= spare) return [...line(start, aside), ...line(aside, over(aside)).slice(1)];
      }
    }
  }
  return line(start, over(start));
}

/** Starts and stops gently. */
function ease(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/** The shorter way round from one heading to another. */
function turn(from: number, to: number): number {
  const by = (to - from) % (Math.PI * 2);
  return by > Math.PI ? by - Math.PI * 2 : by < -Math.PI ? by + Math.PI * 2 : by;
}

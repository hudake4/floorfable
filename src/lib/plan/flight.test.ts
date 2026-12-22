import { describe, expect, it } from "vitest";
import { CASES } from "../../../scripts/eval/cases.ts";
import { courtyard, threeRooms } from "../../test/homes.ts";
import { buildPlan, isInside, pointOnWall, WALL_HEIGHT, type Plan } from "./build.ts";
import { between, gapAlong, gapToWalls, planArrival, wallBlocks, WALL_GAP } from "./entrance.ts";
import { FLIGHT_SECONDS, planFlight, type Pose } from "./flight.ts";
import { EYE_HEIGHT, findBarriers } from "./walk.ts";

const HOMES: Record<string, Plan> = {
  ...Object.fromEntries(Object.entries(CASES).map(([name, c]) => [name, buildPlan(c.plan)])),
  "narrow court": courtyard(1.4),
  "wide court": courtyard(4),
  "narrow court, door in its side": courtyard(1.4, "side"),
  "wide court, door in its side": courtyard(3, "side"),
  "no way in": threeRooms([]),
  "only a garage door": threeRooms([[7.3, 6, 9.7, 6]]),
};
const STEPS = 1500;
const FOV = 70;

/** The camera looking at the middle of the home, `polar` down from straight above. */
function orbit(distance: number, polar: number, azimuth: number): Pose {
  return {
    x: distance * Math.sin(polar) * Math.sin(azimuth),
    y: distance * Math.cos(polar),
    z: distance * Math.sin(polar) * Math.cos(azimuth),
    heading: azimuth,
    pitch: polar - Math.PI / 2,
    fov: 40,
  };
}

function fly(plan: Plan, from: Pose) {
  const arrival = planArrival(plan, findBarriers(plan));
  const flight = planFlight(plan, arrival, from, FOV)!;
  return { arrival, poses: Array.from({ length: STEPS + 1 }, (_, i) => flight.poseAt((i / STEPS) * FLIGHT_SECONDS)) };
}

const VIEWS = [0.001, 0.6, 1.2, Math.PI / 2.1].flatMap((polar) => [0, 1, 2, 3, 4, 5, 6].flatMap((azimuth) => [8, 26, 60].map((d) => orbit(d, polar, azimuth))));

describe.each(Object.entries(HOMES))("flying into %s", (_name, plan) => {
  const flights = VIEWS.map((from) => ({ from, ...fly(plan, from) }));
  const blocks = wallBlocks(plan);

  it("starts where the camera is and ends on your feet", () => {
    for (const { from, arrival, poses } of flights) {
      expect(poses[0]).toMatchObject(Object.fromEntries(Object.entries(from).map(([k, v]) => [k, expect.closeTo(v, 5)])));
      const end = poses.at(-1)!;
      expect(end).toMatchObject({ x: expect.closeTo(arrival.at.x), y: expect.closeTo(EYE_HEIGHT), z: expect.closeTo(arrival.at.z), pitch: expect.closeTo(0), fov: FOV });
      expect(Math.cos(end.heading - arrival.heading)).toBeCloseTo(1);
    }
  });

  it("stays clear of every wall once it's over them, down to the last step", () => {
    for (const { poses } of flights) {
      const closest = Math.min(...poses.filter((p) => !p.climbing).map((p) => gapToWalls(p, blocks)));
      expect(closest).toBeGreaterThan(WALL_GAP - 0.01);
    }
  });

  it("goes in through the door, or straight down into the room", () => {
    for (const { arrival, poses } of flights) {
      const low = poses.filter((p) => !p.climbing && p.y < WALL_HEIGHT);
      const { door } = arrival;
      if (!door) {
        const room = plan.rooms.find((r) => isInside(arrival.at, r.corners))!;
        expect(low.every((p) => isInside(p, room.corners))).toBe(true);
        continue;
      }
      const inside = (p: Pose) => (p.x - door.middle.x) * door.inward.x + (p.z - door.middle.z) * door.inward.z;
      // Never comes down through where a ceiling would be.
      expect(inside(low[0]!)).toBeLessThan(0);
      expect(plan.rooms.some((r) => r.kind !== "outdoor" && isInside(low[0]!, r.corners))).toBe(false);
      const through = low.findIndex((p) => inside(p) >= 0);
      expect(low[through]!.y).toBeCloseTo(EYE_HEIGHT);
      expect(Math.hypot(low[through]!.x - door.middle.x, low[through]!.z - door.middle.z)).toBeLessThan(0.05);
      expect(low.slice(through).every((p) => inside(p) >= 0)).toBe(true);
    }
  });

  it("moves, turns and widens smoothly, without flipping over", () => {
    for (const { poses } of flights) {
      const steps = poses.slice(1).map((b, i) => {
        const a = poses[i]!;
        return { move: Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), heading: Math.abs(b.heading - a.heading), pitch: Math.abs(b.pitch - a.pitch), fov: b.fov - a.fov };
      });
      const most = (key: keyof (typeof steps)[number]) => Math.max(...steps.map((s) => s[key]));
      const second = STEPS / FLIGHT_SECONDS;
      expect(most("heading") * second).toBeLessThan(6);
      expect(most("pitch") * second).toBeLessThan(6);
      expect(Math.min(...steps.map((s) => s.fov))).toBeGreaterThanOrEqual(0);
      // At an even speed each step would be 1/1500 of the way.
      expect(most("move") / steps.reduce((sum, s) => sum + s.move, 0)).toBeLessThan(6 / STEPS);
      expect(Math.min(...poses.map((p) => p.pitch))).toBeGreaterThanOrEqual(-Math.PI / 2);
      expect(Math.max(...poses.map((p) => p.pitch))).toBeLessThan(0.001);
    }
  });
});

describe("planFlight", () => {
  it("looks down until the ceiling is overhead when there's no door to come through", () => {
    for (const from of VIEWS) {
      const { poses } = fly(HOMES["no way in"]!, from);
      const crossing = poses.find((p) => !p.climbing && p.y < WALL_HEIGHT)!;
      expect(crossing.pitch + (crossing.fov / 2) * (Math.PI / 180)).toBeLessThan(0);
    }
  });

  it("climbs out over the walls from inside a room without passing through one", () => {
    const plan = HOMES.apartment!;
    const blocks = wallBlocks(plan);
    const door = planArrival(plan, findBarriers(plan)).door!;
    for (const at of [{ x: 2, y: 1, z: -2 }, { x: -3, y: 0.3, z: 1 }, { ...door.middle, y: 1.5 }]) {
      const { poses } = fly(plan, { ...at, heading: 2, pitch: -0.1, fov: 40 });
      expect(poses[0]!.climbing).toBe(true);
      expect(poses.at(-1)!.climbing).toBe(false);
      expect(poses.every((p) => gapToWalls(p, blocks) > 0)).toBe(true);
    }
  });

  it.each(Object.entries(HOMES))("keeps its distance from walls, doors and windows while climbing, wherever it starts in %s", (_name, plan) => {
    const blocks = wallBlocks(plan);
    const arrival = planArrival(plan, findBarriers(plan));
    // Scattered evenly, and the same every time.
    const starts = Array.from({ length: 200 }, (_, i) => ({ x: (((i * 0.7549) % 1) - 0.5) * plan.width, y: 0.1 + ((i * 0.5698) % 1) * 2.6, z: (((i * 0.4301) % 1) - 0.5) * plan.depth }));
    // Beside the front doorway, and by the edge of its frame.
    if (plan === HOMES.apartment) starts.push({ x: -4.719, y: 1.513, z: 4.277 }, { x: -5.1766, y: 1.3, z: 4.1856 });
    // In the recess of each window.
    for (const wall of plan.walls) {
      for (const { from, to } of wall.openings.filter((o) => o.kind === "window")) {
        const { x, z } = pointOnWall(wall, (from + to) / 2);
        starts.push({ x: x + 0.06, y: 1.5, z: z + 0.06 }, { x: x - 0.06, y: 1.5, z: z - 0.06 });
      }
    }
    for (const at of starts) {
      const room = Math.min(WALL_GAP, gapToWalls(at, blocks));
      if (room === 0) continue;
      const flight = planFlight(plan, arrival, { ...at, heading: 2, pitch: -0.1, fov: 40 }, FOV)!;
      let [from, closest] = [flight.poseAt(0), Infinity];
      for (let t = 0.01; from.climbing; t += 0.01) {
        const to = flight.poseAt(t);
        closest = Math.min(closest, gapAlong(from, to, blocks));
        from = to;
      }
      expect(closest, JSON.stringify(at)).toBeGreaterThan(room - 0.01);
    }
  });

  it("finds the closest a move comes to a wall, even at a corner between two points", () => {
    const plan = HOMES.apartment!;
    const blocks = wallBlocks(plan);
    const from = { x: -5.1766, y: 1.3, z: 4.1856 };
    const spots = Array.from({ length: 16 }, (_, i) => ({ ...from, x: from.x + Math.cos((i * Math.PI) / 8) * 0.5, z: from.z + Math.sin((i * Math.PI) / 8) * 0.5 }));
    for (const to of spots) {
      const sampled = Math.min(...Array.from({ length: 5001 }, (_, i) => gapToWalls(between(from, to, i / 5000), blocks)));
      expect(gapAlong(from, to, blocks)).toBeCloseTo(sampled, 3);
    }
  });

  it("measures wall gaps, including the part above a door", () => {
    const plan = HOMES.apartment!;
    const blocks = wallBlocks(plan);
    const { middle } = planArrival(plan, findBarriers(plan)).door!;
    expect(gapToWalls({ ...middle, y: 1.85 }, blocks)).toBeCloseTo(0.2);
    expect(gapToWalls({ ...middle, y: 2.2 }, blocks)).toBe(0);
    expect(gapToWalls({ ...middle, y: 3 }, blocks)).toBeCloseTo(0.5);
  });
});
